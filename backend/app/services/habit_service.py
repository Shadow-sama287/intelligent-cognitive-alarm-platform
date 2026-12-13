from datetime import datetime, date, timedelta, time, timezone
from typing import Optional
from uuid import UUID
from zoneinfo import ZoneInfo
import numpy as np
from sqlalchemy.orm import Session
from sqlalchemy import func, cast, Date
from app.db.session import SessionLocal
from app.models.telemetry import SolveTelemetry
from app.models.challenge_history import UserChallengeHistory
from app.models.alarm import Alarm
from app.models.user import UserProfile

class HabitScoringService:
    @staticmethod
    def get_user_timezone(db: Session, user_id: UUID) -> str:
        profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()
        return profile.time_zone if profile and profile.time_zone else "UTC"

    @staticmethod
    def _resolve_zoneinfo(tz_str: str):
        try:
            return ZoneInfo(tz_str or "UTC")
        except Exception:
            return timezone.utc

    @staticmethod
    def _to_local_dt(dt: datetime, user_tz) -> datetime:
        utc_dt = dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
        return utc_dt.astimezone(user_tz)

    @staticmethod
    def _circular_mean_minutes(minutes_list: list[float]) -> float:
        angles = [2.0 * np.pi * (m % 1440.0) / 1440.0 for m in minutes_list]
        mean_angle = float(np.arctan2(np.mean(np.sin(angles)), np.mean(np.cos(angles))))
        if mean_angle < 0:
            mean_angle += 2.0 * np.pi
        return mean_angle * 1440.0 / (2.0 * np.pi)

    @staticmethod
    def calculate_streak_days(db: Session, user_id: UUID) -> int:
        """
        Calculates consecutive days up to today/yesterday (in the user's local timezone)
        on which the user successfully solved an alarm challenge.
        """
        user_tz = HabitScoringService._resolve_zoneinfo(
            HabitScoringService.get_user_timezone(db, user_id)
        )

        solve_rows = db.query(UserChallengeHistory.solved_at).filter(
            UserChallengeHistory.user_id == str(user_id)
        ).all()

        if not solve_rows:
            return 0

        dates_set = {
            HabitScoringService._to_local_dt(row[0], user_tz).date()
            for row in solve_rows
            if row[0] is not None
        }
        if not dates_set:
            return 0

        today = datetime.now(timezone.utc).astimezone(user_tz).date()
        yesterday = today - timedelta(days=1)

        if today in dates_set:
            current_check = today
        elif yesterday in dates_set:
            current_check = yesterday
        else:
            return 0

        streak = 0
        while current_check in dates_set:
            streak += 1
            current_check -= timedelta(days=1)

        return streak

    @staticmethod
    def calculate_wake_up_consistency(db: Session, user_id: UUID) -> float:
        """
        Calculates wake-up consistency percentage by comparing scheduled alarm times
        against actual solve timestamps, converted to the user's local timezone
        with midnight wraparound handling.
        """
        user_tz = HabitScoringService._resolve_zoneinfo(
            HabitScoringService.get_user_timezone(db, user_id)
        )

        active_alarms = db.query(Alarm).filter(
            Alarm.user_id == user_id,
            Alarm.is_active == True
        ).all()

        if not active_alarms:
            return 100.0

        # Parse alarm time strings (e.g. "07:00")
        target_minutes_list = []
        for alarm in active_alarms:
            try:
                parts = alarm.alarm_time.split(":")
                target_minutes_list.append(int(parts[0]) * 60 + int(parts[1]))
            except (ValueError, AttributeError):
                continue

        if not target_minutes_list:
            return 100.0

        avg_target_minutes = HabitScoringService._circular_mean_minutes(target_minutes_list)

        # Fetch recent user solve logs (last 30 days)
        cutoff_date = datetime.utcnow() - timedelta(days=30)
        solves = db.query(UserChallengeHistory).filter(
            UserChallengeHistory.user_id == str(user_id),
            UserChallengeHistory.solved_at >= cutoff_date
        ).all()

        if not solves:
            return 100.0

        variances = []
        for solve in solves:
            # Convert UTC solved_at timestamp to the user's local timezone
            local_dt = HabitScoringService._to_local_dt(solve.solved_at, user_tz)

            solve_minutes = local_dt.hour * 60 + local_dt.minute
            raw_diff = abs(solve_minutes - avg_target_minutes)
            diff = min(raw_diff, 1440.0 - raw_diff)

            # Penalize variance
            if diff <= 10:
                score = 100.0
            elif diff <= 30:
                score = 100.0 - ((diff - 10) * 2.5)
            else:
                score = max(0.0, 50.0 - ((diff - 30) * 1.0))

            variances.append(score)

        return round(float(np.mean(variances)), 1)

    @staticmethod
    def calculate_sleep_adherence(db: Session, user_id: UUID) -> float:
        """
        Calculates sleep schedule adherence based on the circular standard deviation
        of local wake-up times over the last 30 days (midnight-wrap safe).
        """
        user_tz = HabitScoringService._resolve_zoneinfo(
            HabitScoringService.get_user_timezone(db, user_id)
        )

        cutoff_date = datetime.utcnow() - timedelta(days=30)
        solves = db.query(UserChallengeHistory).filter(
            UserChallengeHistory.user_id == str(user_id),
            UserChallengeHistory.solved_at >= cutoff_date
        ).all()

        if len(solves) < 2:
            return 100.0

        solve_minutes = []
        for s in solves:
            local_dt = HabitScoringService._to_local_dt(s.solved_at, user_tz)
            solve_minutes.append(local_dt.hour * 60 + local_dt.minute)

        mean_minutes = HabitScoringService._circular_mean_minutes(solve_minutes)
        wrapped_diffs = []
        for m in solve_minutes:
            raw_diff = abs(m - mean_minutes)
            wrapped_diffs.append(min(raw_diff, 1440.0 - raw_diff))

        std_dev = float(np.sqrt(np.mean([d ** 2 for d in wrapped_diffs])))

        # Penalty factor: higher variance across days drops adherence
        adherence = max(0.0, 100.0 - (std_dev * 1.5))
        return round(adherence, 1)

    @staticmethod
    def calculate_habit_score(user_id: UUID, db: Optional[Session] = None) -> dict:
        owns_session = db is None
        session: Session = db or SessionLocal()
        try:
            # 0. Streak Days
            streak_days = HabitScoringService.calculate_streak_days(session, user_id)

            # 1. Real Dynamic Wake-Up Consistency (35%)
            wake_up_consistency = HabitScoringService.calculate_wake_up_consistency(session, user_id)

            # 2. Snooze Penalty (25%)
            avg_snoozes = session.query(
                func.avg(SolveTelemetry.snooze_count)
            ).filter(
                SolveTelemetry.user_id == user_id
            ).scalar()

            if avg_snoozes is None:
                avg_snoozes = 0.0

            snooze_penalty = max(
                0.0,
                100.0 - (float(avg_snoozes) * 15)
            )

            # 3. Challenge Success Rate (20%)
            total_telemetry = session.query(func.count(SolveTelemetry.id)).filter(
                SolveTelemetry.user_id == user_id
            ).scalar() or 0

            if total_telemetry == 0:
                challenge_success_rate = 100.0
            else:
                successful_solves = session.query(func.count(SolveTelemetry.id)).filter(
                    SolveTelemetry.user_id == user_id,
                    SolveTelemetry.attempts <= 3
                ).scalar() or 0
                challenge_success_rate = min(100.0, max(0.0, (float(successful_solves) / float(total_telemetry)) * 100.0))

            # 4. Goal Adherence (20%)
            goal_adherence = HabitScoringService.calculate_sleep_adherence(
                session,
                user_id
            )

            # Final Weighted Calculation
            habit_score = round(
                (0.35 * wake_up_consistency) +
                (0.25 * snooze_penalty) +
                (0.20 * challenge_success_rate) +
                (0.20 * goal_adherence),
                1
            )

            return {
                "habit_score": habit_score,
                "streak_days": streak_days,
                "breakdown": {
                    "wake_consistency": wake_up_consistency,
                    "avg_snoozes": round(float(avg_snoozes), 1),
                    "snooze_penalty": round(snooze_penalty, 1),
                    "success_rate": round(challenge_success_rate, 1),
                    "goal_adherence": goal_adherence
                }
            }
        finally:
            if owns_session:
                session.close()

habit_service = HabitScoringService()