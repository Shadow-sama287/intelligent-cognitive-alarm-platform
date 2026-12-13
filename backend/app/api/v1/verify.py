import math
import re
import time
import logging
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.db.redis import redis_client
from app.db.session import get_db
from app.models.challenge_history import UserChallengeHistory
from app.schemas.common import ResponseModel
from app.api.deps import get_current_user
from app.models.user import User
from app.core.state_machine import AlarmStateMachine, AlarmState
from app.services.evaluation_service import evaluator_service
from app.services.challenge_service import challenge_service
from app.services.telemetry_service import telemetry_service
from app.services.progression_service import progression_service

logger = logging.getLogger(__name__)
router = APIRouter()


def normalize_answer(ans: str) -> str:
    """Fuzzy normalization for answer comparison.

    Strips leading/trailing punctuation (preserving leading minus signs for
    negative numbers), removes leading articles (a/an/the), collapses internal
    whitespace, and normalizes numeric strings ("12.0" -> "12").
    """
    if ans is None:
        return ""
    ans = str(ans).strip().lower()
    ans = re.sub(r'^[^\w\s-]+|[^\w\s]+$', '', ans)
    ans = re.sub(r'^(a|an|the)\s+', '', ans)
    ans = re.sub(r'\s+', ' ', ans).strip()
    if re.fullmatch(r'-?\d+(?:\.\d+)?', ans):
        as_float = float(ans)
        if math.isfinite(as_float):
            ans = str(int(as_float)) if as_float.is_integer() else str(as_float)
    return ans.strip()


def _invalidate_user_caches(user_id: str) -> None:
    try:
        redis_client.r.delete(
            f"recommendations:{user_id}",
            f"dda_recommendation:{user_id}",
        )
    except Exception as exc:
        logger.warning(f"Failed to invalidate Redis caches for user {user_id}: {exc}")


class VerifyAnswerRequest(BaseModel):
    session_id: str
    user_answer: str


class VerifyAnswerResponse(BaseModel):
    is_correct: bool
    time_taken_seconds: float
    attempts: int
    session_cleared: bool
    time_expired: bool = False
    new_challenge: dict | None = None
    status: str | None = None
    time_penalty_seconds: int = 0
    current_streak: int = 0
    required_streak: int = 1


@router.post("/verify", response_model=ResponseModel[VerifyAnswerResponse])
def verify_challenge_answer(
    payload: VerifyAnswerRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    session = redis_client.get_session(payload.session_id)

    if not session:
        raise HTTPException(status_code=404, detail="Alarm session expired or invalid")

    if session["user_id"] != str(current_user.id):
        raise HTTPException(status_code=403, detail="Unauthorized session access")

    # Enforce that the alarm is in RINGING state before accepting answers
    current_state = AlarmState(session.get("status", "ringing"))
    if current_state != AlarmState.RINGING:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot verify answer: alarm is in '{current_state.value}' state, expected 'ringing'"
        )

    # --- Time Penalty Check ---
    time_penalty = session.get("time_penalty_seconds", 0)
    if evaluator_service.is_time_expired(session, time_penalty):
        difficulty = session.get("difficulty", "medium")
        category = session.get("category", "math")

        new_challenge = challenge_service.generate_challenge(
            db=db,
            user_id=str(current_user.id),
            category=category,
            difficulty=difficulty,
        )

        session["challenge_id"] = new_challenge["_id"]
        session["correct_answer"] = str(new_challenge["correct_answer"]).strip().lower()
        session["start_time"] = time.time()
        session["time_limit_seconds"] = new_challenge.get("time_limit_seconds", 60)
        session["prompt"] = new_challenge.get("prompt", new_challenge.get("question", ""))
        session["attempts"] = 0
        redis_client.set_session(payload.session_id, session, ttl_seconds=300)

        challenge_payload = {k: v for k, v in new_challenge.items() if k != "correct_answer"}

        return ResponseModel(
            message="Time expired! Here's a new challenge. Keep trying!",
            data=VerifyAnswerResponse(
                is_correct=False,
                time_taken_seconds=0,
                attempts=0,
                session_cleared=False,
                time_expired=True,
                new_challenge=challenge_payload,
                status=session["status"],
                time_penalty_seconds=session.get("time_penalty_seconds", 0),
                current_streak=session.get("current_streak", 0),
                required_streak=session.get("required_streak", 1),
            )
        )

    # --- Normal Answer Verification ---
    session["attempts"] += 1
    submitted = normalize_answer(payload.user_answer)
    expected = normalize_answer(session["correct_answer"])

    is_correct = (submitted == expected)
    solve_time = round(time.time() - session["start_time"], 2)

    if is_correct:
        current_streak = session.get("current_streak", 0) + 1
        required_streak = session.get("required_streak", 1)

        # Log history & telemetry for this solve
        history_entry = UserChallengeHistory(
            user_id=str(current_user.id),
            category=session.get("category", "unknown"),
            difficulty=session.get("difficulty", "medium"),
            prompt=session.get("prompt", ""),
            correct_answer=session["correct_answer"],
            time_taken_seconds=solve_time,
            attempts=session["attempts"],
        )
        db.add(history_entry)
        db.commit()

        telemetry_service.log_solve(
            user_id=current_user.id,
            category=session.get("category", "unknown"),
            difficulty=session.get("difficulty", "medium"),
            solve_time=solve_time,
            attempts=session["attempts"],
            snooze_count=session.get("snooze_count", 0)
        )

        _invalidate_user_caches(str(current_user.id))

        if current_streak < required_streak:
            # Streak incomplete — generate next challenge step
            session["current_streak"] = current_streak
            difficulty = session.get("difficulty", "medium")
            category = session.get("category", "math")

            new_challenge = challenge_service.generate_challenge(
                db=db,
                user_id=str(current_user.id),
                category=category,
                difficulty=difficulty,
            )

            session["challenge_id"] = new_challenge["_id"]
            session["correct_answer"] = str(new_challenge["correct_answer"]).strip().lower()
            session["start_time"] = time.time()
            session["time_limit_seconds"] = new_challenge.get("time_limit_seconds", 60)
            session["prompt"] = new_challenge.get("prompt", new_challenge.get("question", ""))
            session["attempts"] = 0
            redis_client.set_session(payload.session_id, session, ttl_seconds=300)

            challenge_payload = {k: v for k, v in new_challenge.items() if k != "correct_answer"}

            remaining = required_streak - current_streak
            return ResponseModel(
                message=f"Step {current_streak}/{required_streak} solved! Solve {remaining} more challenge(s) to dismiss the alarm.",
                data=VerifyAnswerResponse(
                    is_correct=True,
                    time_taken_seconds=solve_time,
                    attempts=0,
                    session_cleared=False,
                    new_challenge=challenge_payload,
                    status=session["status"],
                    time_penalty_seconds=session.get("time_penalty_seconds", 0),
                    current_streak=current_streak,
                    required_streak=required_streak,
                )
            )
        else:
            # Full streak completed! Alarm dismissed.
            AlarmStateMachine.transition(AlarmState.RINGING, AlarmState.SOLVED)
            progression_service.evaluate_and_update_user_difficulty(db, current_user.id)
            redis_client.delete_session(payload.session_id)
            return ResponseModel(
                message="All streak challenges solved! Alarm dismissed.",
                data=VerifyAnswerResponse(
                    is_correct=True,
                    time_taken_seconds=solve_time,
                    attempts=session["attempts"],
                    session_cleared=True,
                    status=AlarmState.SOLVED.value,
                    time_penalty_seconds=session.get("time_penalty_seconds", 0),
                    current_streak=current_streak,
                    required_streak=required_streak,
                )
            )
    else:
        # Update attempts in Redis
        redis_client.set_session(payload.session_id, session)
        return ResponseModel(
            message="Incorrect answer. Try again!",
            data=VerifyAnswerResponse(
                is_correct=False,
                time_taken_seconds=solve_time,
                attempts=session["attempts"],
                session_cleared=False,
                status=session["status"],
                time_penalty_seconds=session.get("time_penalty_seconds", 0),
                current_streak=session.get("current_streak", 0),
                required_streak=session.get("required_streak", 1),
            )
        )