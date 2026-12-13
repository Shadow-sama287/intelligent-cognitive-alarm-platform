import logging
from typing import List, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.schemas.common import ResponseModel
from app.api.deps import get_current_user
from app.db.session import get_db
from app.db.redis import redis_client
from app.models.user import User, UserProfile
from app.models.telemetry import SolveTelemetry
from app.models.challenge_history import UserChallengeHistory

logger = logging.getLogger(__name__)
router = APIRouter()

VALID_DIFFICULTIES = {"beginner", "easy", "medium", "hard", "expert"}


def _normalize_utc_timestamp(ts: Optional[datetime]) -> Optional[datetime]:
    if ts is None:
        return None
    if ts.tzinfo is not None:
        return ts.astimezone(timezone.utc).replace(tzinfo=None)
    return ts


def _invalidate_user_ml_caches(user_id) -> None:
    try:
        redis_client.r.delete(
            f"recommendations:{user_id}",
            f"dda_recommendation:{user_id}",
        )
    except Exception as e:
        logger.debug(f"Redis cache invalidation skipped for user {user_id}: {e}")


class TelemetryLogRequest(BaseModel):
    category: str
    difficulty: str
    solve_time_seconds: float
    attempts: int
    snooze_count: int
    timestamp: Optional[datetime] = None
    prompt: Optional[str] = None
    correct_answer: Optional[str] = None


class DifficultyPreferenceRequest(BaseModel):
    preferred_difficulty: str


@router.post("/solve", response_model=ResponseModel[dict])
def log_solve_telemetry(
    payload: TelemetryLogRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    normalized_ts = _normalize_utc_timestamp(payload.timestamp) or datetime.utcnow()
    entry = SolveTelemetry(
        user_id=current_user.id,
        category=payload.category,
        difficulty=payload.difficulty,
        solve_time_seconds=payload.solve_time_seconds,
        attempts=payload.attempts,
        snooze_count=payload.snooze_count,
        created_at=normalized_ts,
    )
    db.add(entry)
    db.commit()
    _invalidate_user_ml_caches(current_user.id)
    return ResponseModel(message="Telemetry logged successfully", data={})


@router.post("/batch", response_model=ResponseModel[dict])
def log_batch_telemetry(
    payload: List[TelemetryLogRequest],
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    for item in payload:
        normalized_ts = _normalize_utc_timestamp(item.timestamp) or datetime.utcnow()
        telemetry_entry = SolveTelemetry(
            user_id=current_user.id,
            category=item.category,
            difficulty=item.difficulty,
            solve_time_seconds=item.solve_time_seconds,
            attempts=item.attempts,
            snooze_count=item.snooze_count,
            created_at=normalized_ts,
        )
        history_entry = UserChallengeHistory(
            user_id=str(current_user.id),
            category=item.category,
            difficulty=item.difficulty,
            prompt=item.prompt or f"Offline {item.category} challenge ({item.difficulty})",
            correct_answer=item.correct_answer or "offline_solved",
            time_taken_seconds=item.solve_time_seconds,
            attempts=item.attempts,
            solved_at=normalized_ts,
        )
        db.add(telemetry_entry)
        db.add(history_entry)

    if payload:
        db.commit()

    _invalidate_user_ml_caches(current_user.id)
    return ResponseModel(
        message=f"Successfully synced {len(payload)} offline telemetry records",
        data={"synced_count": len(payload)},
    )


@router.put("/difficulty-preference", response_model=ResponseModel[dict])
def update_difficulty_preference(
    payload: DifficultyPreferenceRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    normalized = (payload.preferred_difficulty or "").strip().lower()
    if normalized not in VALID_DIFFICULTIES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid difficulty '{payload.preferred_difficulty}'. Must be one of: beginner, easy, medium, hard, expert.",
        )

    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    if not profile:
        raise HTTPException(status_code=404, detail="User profile not found")

    profile.difficulty_preference = normalized
    db.commit()
    db.refresh(profile)

    _invalidate_user_ml_caches(current_user.id)
    return ResponseModel(
        message="Difficulty preference updated successfully",
        data={"preferred_difficulty": profile.difficulty_preference},
    )