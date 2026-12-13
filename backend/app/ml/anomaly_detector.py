from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID
import numpy as np
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.models.telemetry import SolveTelemetry


def _to_naive_utc(dt: datetime) -> datetime:
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


class AnomalyDetector:
    """
    Lightweight statistical anomaly detector for wake-up habit telemetry.
    Detects:
      1. Abnormal snooze spikes (3-day avg >= 2.5x 30-day baseline or z-score > 2.0)
      2. Sudden solve-time degradation (3-day avg spike or z-score > 2.0)
    """

    RECENT_WINDOW_DAYS = 3
    BASELINE_WINDOW_DAYS = 30
    SNOOZE_RATIO_THRESHOLD = 2.5
    SOLVE_TIME_RATIO_THRESHOLD = 1.75
    Z_SCORE_THRESHOLD = 2.0

    @classmethod
    def detect_from_records(
        cls,
        records: list[dict],
        now: Optional[datetime] = None,
    ) -> dict:
        """
        Pure statistical detection over telemetry dicts containing:
        `snooze_count`, `solve_time_seconds` (or `solve_time`), and `created_at` (datetime).
        """
        ref_now = _to_naive_utc(now) if now else datetime.utcnow()
        recent_cutoff = ref_now - timedelta(days=cls.RECENT_WINDOW_DAYS)
        baseline_cutoff = ref_now - timedelta(days=cls.BASELINE_WINDOW_DAYS)

        recent_records = []
        older_baseline_records = []
        all_baseline_records = []

        for rec in records:
            ts = rec.get("created_at")
            if ts is None:
                continue
            if isinstance(ts, str):
                try:
                    ts = datetime.fromisoformat(ts.replace("Z", "+00:00"))
                except ValueError:
                    continue
            if not isinstance(ts, datetime):
                continue
            ts = _to_naive_utc(ts)

            if ts < baseline_cutoff:
                continue
            all_baseline_records.append(rec)
            if ts >= recent_cutoff:
                recent_records.append(rec)
            else:
                older_baseline_records.append(rec)

        # Prefer pre-recent older records as baseline so a sudden spike doesn't mask itself;
        # require at least 2 baseline samples and 1 recent sample.
        baseline_pool = older_baseline_records if len(older_baseline_records) >= 2 else all_baseline_records

        anomalies: list[dict] = []

        if recent_records and len(baseline_pool) >= 2:
            # 1. Snooze Spike Detection
            recent_snoozes = [float(r.get("snooze_count", 0) or 0) for r in recent_records]
            baseline_snoozes = [float(r.get("snooze_count", 0) or 0) for r in baseline_pool]

            recent_snooze_avg = float(np.mean(recent_snoozes))
            baseline_snooze_avg = float(np.mean(baseline_snoozes))
            baseline_snooze_std = float(np.std(baseline_snoozes))

            snooze_z = (
                (recent_snooze_avg - baseline_snooze_avg) / baseline_snooze_std
                if baseline_snooze_std > 1e-6
                else (3.0 if recent_snooze_avg > baseline_snooze_avg + 1.0 else 0.0)
            )

            snooze_ratio_triggered = (
                (baseline_snooze_avg > 0 and recent_snooze_avg >= cls.SNOOZE_RATIO_THRESHOLD * baseline_snooze_avg and recent_snooze_avg >= 1.0)
                or (baseline_snooze_avg == 0 and recent_snooze_avg >= 2.0)
            )
            snooze_z_triggered = snooze_z > cls.Z_SCORE_THRESHOLD and recent_snooze_avg > baseline_snooze_avg

            if snooze_ratio_triggered or snooze_z_triggered:
                severity = (
                    "high"
                    if snooze_z > 3.0 or (baseline_snooze_avg > 0 and recent_snooze_avg >= 3.5 * baseline_snooze_avg)
                    else "medium"
                )
                anomalies.append({
                    "type": "snooze_spike",
                    "severity": severity,
                    "metric": "snooze_count",
                    "recent_avg": round(recent_snooze_avg, 2),
                    "baseline_avg": round(baseline_snooze_avg, 2),
                    "z_score": round(snooze_z, 2),
                    "message": (
                        f"Abnormal snooze spike detected: your 3-day average ({recent_snooze_avg:.1f} snoozes) "
                        f"is sharply above your 30-day baseline ({baseline_snooze_avg:.1f})."
                    ),
                })

            # 2. Sudden Solve-Time Degradation Detection
            recent_times = [
                float(r.get("solve_time_seconds", r.get("solve_time", 0)) or 0)
                for r in recent_records
            ]
            baseline_times = [
                float(r.get("solve_time_seconds", r.get("solve_time", 0)) or 0)
                for r in baseline_pool
            ]

            recent_time_avg = float(np.mean(recent_times))
            baseline_time_avg = float(np.mean(baseline_times))
            baseline_time_std = float(np.std(baseline_times))

            time_z = (
                (recent_time_avg - baseline_time_avg) / baseline_time_std
                if baseline_time_std > 1e-6
                else (3.0 if recent_time_avg >= baseline_time_avg + 15.0 else 0.0)
            )

            time_ratio_triggered = (
                baseline_time_avg > 0
                and recent_time_avg >= cls.SOLVE_TIME_RATIO_THRESHOLD * baseline_time_avg
                and (recent_time_avg - baseline_time_avg) >= 10.0
            )
            time_z_triggered = time_z > cls.Z_SCORE_THRESHOLD and (recent_time_avg - baseline_time_avg) >= 5.0

            if time_ratio_triggered or time_z_triggered:
                severity = "high" if time_z > 3.0 or recent_time_avg >= 2.5 * max(baseline_time_avg, 1.0) else "medium"
                anomalies.append({
                    "type": "solve_time_degradation",
                    "severity": severity,
                    "metric": "solve_time_seconds",
                    "recent_avg": round(recent_time_avg, 2),
                    "baseline_avg": round(baseline_time_avg, 2),
                    "z_score": round(time_z, 2),
                    "message": (
                        f"Sudden solve-time slowdown detected: your 3-day average ({recent_time_avg:.1f}s) "
                        f"increased significantly vs your 30-day baseline ({baseline_time_avg:.1f}s)."
                    ),
                })

        return {
            "has_anomalies": len(anomalies) > 0,
            "anomalies": anomalies,
            "summary": {
                "recent_window_days": cls.RECENT_WINDOW_DAYS,
                "baseline_window_days": cls.BASELINE_WINDOW_DAYS,
                "recent_sample_count": len(recent_records),
                "baseline_sample_count": len(baseline_pool),
            },
        }

    @classmethod
    def detect_user_anomalies(cls, user_id: UUID, db: Optional[Session] = None) -> dict:
        owns_session = db is None
        session = db or SessionLocal()
        try:
            cutoff = datetime.utcnow() - timedelta(days=cls.BASELINE_WINDOW_DAYS)
            rows = (
                session.query(SolveTelemetry)
                .filter(
                    SolveTelemetry.user_id == user_id,
                    SolveTelemetry.created_at >= cutoff,
                )
                .order_by(SolveTelemetry.created_at.asc())
                .all()
            )
            records = [
                {
                    "snooze_count": r.snooze_count,
                    "solve_time_seconds": r.solve_time_seconds,
                    "attempts": r.attempts,
                    "created_at": r.created_at,
                }
                for r in rows
            ]
            return cls.detect_from_records(records)
        finally:
            if owns_session:
                session.close()


anomaly_detector = AnomalyDetector()
