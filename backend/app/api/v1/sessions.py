import inspect
import logging
import time
import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.state_machine import AlarmState, AlarmStateMachine
from app.db.redis import redis_client
from app.db.session import get_db
from app.ml.dda_engine import dda_engine
from app.models.alarm import Alarm
from app.models.challenge import normalize_category, normalize_difficulty
from app.models.user import User
from app.schemas.common import ResponseModel
from app.services.challenge_service import challenge_service
from app.services.telemetry_service import telemetry_service

logger = logging.getLogger(__name__)
router = APIRouter()


def _save_session_with_pointer(session_id: str, session_data: dict, user_id: str, ttl_seconds: int = 300) -> None:
    params = inspect.signature(redis_client.set_session).parameters
    if "user_id" in params:
        redis_client.set_session(session_id, session_data, ttl_seconds=ttl_seconds, user_id=user_id)
    else:
        redis_client.set_session(session_id, session_data, ttl_seconds=ttl_seconds)
        try:
            if hasattr(redis_client, "r"):
                redis_client.r.setex(f"user_active_session:{user_id}", ttl_seconds, session_id)
        except Exception as exc:
            logger.warning(f"Failed to set user_active_session pointer for user {user_id}: {exc}")


@router.post("/start", response_model=ResponseModel[dict])
def start_alarm_session(
    alarm_id: str,
    category: str = "math",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session_id = str(uuid.uuid4())
    normalized_category = normalize_category(category, default="math") or "math"

    # Check per-alarm difficulty_override if alarm_id is a valid UUID belonging to current_user
    difficulty_override = None
    try:
        parsed_alarm_id = uuid.UUID(str(alarm_id))
        alarm = (
            db.query(Alarm)
            .filter(Alarm.id == parsed_alarm_id, Alarm.user_id == current_user.id)
            .first()
        )
        if alarm and alarm.difficulty_override:
            difficulty_override = normalize_difficulty(alarm.difficulty_override, default=None)
    except (ValueError, TypeError):
        alarm = None
    except Exception as exc:
        logger.warning(f"Could not inspect alarm {alarm_id} for difficulty_override: {exc}")

    if difficulty_override:
        difficulty = difficulty_override
    else:
        history = telemetry_service.get_user_solve_history(current_user.id, limit=5)
        if history:
            difficulty = normalize_difficulty(
                dda_engine.predict_next_difficulty(history),
                default="medium",
            ) or "medium"
        else:
            profile_diff = (
                current_user.profile.difficulty_preference
                if current_user.profile and current_user.profile.difficulty_preference
                else "medium"
            )
            difficulty = normalize_difficulty(profile_diff, default="medium") or "medium"

    challenge = challenge_service.generate_challenge(
        db=db,
        user_id=str(current_user.id),
        category=normalized_category,
        difficulty=difficulty,
    )

    # Enforce valid state transition
    AlarmStateMachine.transition(AlarmState.IDLE, AlarmState.RINGING)

    time_limit_seconds = int(challenge.get("time_limit_seconds", 60))

    session_data = {
        "session_id": session_id,
        "user_id": str(current_user.id),
        "alarm_id": alarm_id,
        "challenge_id": challenge["_id"],
        "correct_answer": str(challenge["correct_answer"]).strip().lower(),
        "start_time": time.time(),
        "time_limit_seconds": time_limit_seconds,
        "attempts": 0,
        "snooze_count": 0,
        "required_streak": 1,
        "current_streak": 0,
        "status": AlarmState.RINGING.value,
        # Fields needed for performance logging in verify.py
        "category": normalized_category,
        "difficulty": difficulty,
        "prompt": challenge.get("prompt", challenge.get("question", "")),
    }

    # Save to Redis for 5 minutes (300s) + user pointer key
    _save_session_with_pointer(session_id, session_data, str(current_user.id), ttl_seconds=300)

    # Sanitize payload sent to frontend (remove answer)
    challenge_payload = {k: v for k, v in challenge.items() if k != "correct_answer"}

    return ResponseModel(
        message="Alarm session initialized",
        data={
            "session_id": session_id,
            "challenge": challenge_payload,
            "status": session_data["status"],
            "required_streak": session_data["required_streak"],
            "current_streak": session_data["current_streak"],
            "time_limit_seconds": time_limit_seconds,
        },
    )