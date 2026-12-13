import uuid
import time
import logging
import redis as redis_pkg
from fastapi import APIRouter, HTTPException, Depends
from sqlalchemy.orm import Session
from app.db.redis import redis_client
from app.db.session import get_db
from app.services.snooze_service import snooze_service
from app.services.generators.llm_gen import llm_gen
from app.services.generators.fallback_gen import fallback_gen
from app.services.challenge_service import challenge_service
from app.core.state_machine import AlarmStateMachine, AlarmState
from app.schemas.common import ResponseModel
from app.api.deps import get_current_user
from app.models.user import User

logger = logging.getLogger(__name__)
router = APIRouter()

SNOOZE_DURATION_SECONDS = 300
SNOOZE_REDIS_TTL_SECONDS = 900


def _generate_fallback_challenge(category: str, difficulty: str) -> dict:
    if hasattr(fallback_gen, "generate"):
        challenge = fallback_gen.generate(category=category, difficulty=difficulty)
    else:
        cat = (category or "math").lower()
        gen_map = {
            "math": getattr(fallback_gen, "generate_math", None),
            "logic": getattr(fallback_gen, "generate_logic", None),
            "memory": getattr(fallback_gen, "generate_memory", None),
            "stroop": getattr(fallback_gen, "generate_stroop", None),
            "pattern": getattr(fallback_gen, "generate_pattern", None),
            "riddles": getattr(fallback_gen, "generate_riddles", None),
            "trivia": getattr(fallback_gen, "generate_trivia", None),
        }
        fn = gen_map.get(cat) or fallback_gen.generate_math
        challenge = fn(difficulty)
    challenge.setdefault("_id", f"fallback-{uuid.uuid4()}")
    return challenge


def _build_active_snooze_payload(session_id: str, session: dict) -> dict:
    safe_session = {k: v for k, v in session.items() if k != "correct_answer"}
    safe_session.setdefault("session_id", session_id)
    if "snooze_until" in session and session["snooze_until"] is not None:
        safe_session["ttl_seconds"] = max(0, int(float(session["snooze_until"]) - time.time()))
    else:
        ttl = redis_client.r.ttl(f"session:{session_id}")
        safe_session["ttl_seconds"] = max(0, ttl if isinstance(ttl, int) else 0)
    return safe_session


@router.post("/snooze", response_model=ResponseModel[dict])
def snooze_alarm(session_id: str, current_user: User = Depends(get_current_user)):
    session = redis_client.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session expired")

    if session.get("user_id") != str(current_user.id):
        raise HTTPException(status_code=403, detail="Unauthorized session access")

    # Enforce valid state transition: RINGING -> SNOOZED
    try:
        current_state = AlarmState(session.get("status", "ringing"))
        AlarmStateMachine.transition(current_state, AlarmState.SNOOZED)
    except ValueError as e:
        logger.error(f"Invalid state transition for session {session_id}: {e}")
        raise HTTPException(status_code=400, detail=str(e))

    snooze_count = session.get("snooze_count", 0) + 1
    current_difficulty = session.get("difficulty", "medium")

    profile = current_user.profile
    snooze_limit = profile.snooze_limit if profile else 3
    escalate = profile.escalate_difficulty if profile else True
    time_pen = profile.time_penalty_enabled if profile else True

    penalty = snooze_service.calculate_snooze_penalty(
        current_difficulty,
        snooze_count,
        snooze_limit=snooze_limit,
        escalate_difficulty=escalate,
        time_penalty_enabled=time_pen,
    )

    if not penalty["snooze_allowed"]:
        raise HTTPException(status_code=400, detail="Snooze limit reached! You MUST solve the challenge now.")

    snooze_until = time.time() + SNOOZE_DURATION_SECONDS
    session["snooze_count"] = snooze_count
    session["required_streak"] = snooze_count + 1
    session["current_streak"] = 0
    session["status"] = AlarmState.SNOOZED.value
    session["difficulty"] = penalty["new_difficulty"]
    session["time_penalty_seconds"] = penalty["time_penalty_seconds"]
    session["snooze_until"] = snooze_until
    redis_client.set_session(session_id, session, ttl_seconds=SNOOZE_REDIS_TTL_SECONDS)

    penalty["status"] = session["status"]
    penalty["snooze_until"] = snooze_until
    penalty["current_streak"] = session["current_streak"]
    penalty["required_streak"] = session["required_streak"]
    penalty["time_limit_seconds"] = session.get("time_limit_seconds", 60)

    logger.info(f"User {current_user.id} snoozed session {session_id}. Count: {snooze_count}/{snooze_limit}")

    return ResponseModel(
        message=f"Alarm snoozed ({snooze_count}/{snooze_limit}). Difficulty escalated to {penalty['new_difficulty']}!",
        data=penalty,
    )


@router.post("/re-ring", response_model=ResponseModel[dict])
def re_ring_alarm(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Called when the snooze timer expires (after 5 minutes).
    Transitions alarm from SNOOZED -> RINGING and generates a NEW challenge
    at the escalated difficulty level.
    """
    session = redis_client.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session expired")

    if session.get("user_id") != str(current_user.id):
        raise HTTPException(status_code=403, detail="Unauthorized session access")

    # Enforce valid transition: SNOOZED -> RINGING cleanly (no 500 on duplicate re-ring)
    try:
        current_state = AlarmState(session.get("status", "snoozed"))
    except ValueError as e:
        logger.error(f"Unrecognized state for session {session_id}: {e}")
        raise HTTPException(status_code=400, detail=f"Invalid session state: {session.get('status')}")

    if current_state == AlarmState.RINGING:
        logger.warning(f"Duplicate re-ring received for already-ringing session {session_id}")
        raise HTTPException(status_code=400, detail="Alarm session is already ringing")

    try:
        AlarmStateMachine.transition(current_state, AlarmState.RINGING)
    except ValueError as e:
        logger.error(f"Invalid state transition for session {session_id}: {e}")
        raise HTTPException(status_code=400, detail=str(e))

    # Generate a new challenge at the escalated difficulty
    difficulty = session.get("difficulty", "medium")
    category = session.get("category", "math")

    new_challenge = None
    if hasattr(challenge_service, "generate_challenge"):
        try:
            new_challenge = challenge_service.generate_challenge(
                db=db,
                user_id=str(current_user.id),
                category=category,
                difficulty=difficulty,
            )
        except Exception as e:
            logger.error(f"challenge_service.generate_challenge failed on re-ring: {e}")

    if not new_challenge:
        try:
            new_challenge = llm_gen.generate(
                db=db,
                user_id=str(current_user.id),
                difficulty=difficulty,
                category=category,
            )
            if new_challenge:
                new_challenge.setdefault("_id", f"gen-{uuid.uuid4()}")
        except Exception as e:
            logger.error(f"Failed to generate challenge via LLM on re-ring: {e}")

    if not new_challenge:
        try:
            new_challenge = challenge_service.get_random_challenge(
                category=category,
                difficulty=difficulty,
            )
        except Exception as e:
            logger.error(f"Failed to fetch random challenge on re-ring: {e}")

    if not new_challenge:
        new_challenge = _generate_fallback_challenge(category=category, difficulty=difficulty)

    # Update session with new challenge, reset timer and attempts
    session["challenge_id"] = new_challenge.get("_id", f"gen-{uuid.uuid4()}")
    session["correct_answer"] = str(new_challenge["correct_answer"]).strip().lower()
    session["start_time"] = time.time()
    session["time_limit_seconds"] = new_challenge.get("time_limit_seconds", 60)
    session["prompt"] = new_challenge.get("prompt", new_challenge.get("question", ""))
    session["attempts"] = 0
    session["status"] = AlarmState.RINGING.value
    session.pop("snooze_until", None)
    redis_client.set_session(session_id, session, ttl_seconds=SNOOZE_REDIS_TTL_SECONDS)

    # Sanitize (remove answer from payload)
    challenge_payload = {k: v for k, v in new_challenge.items() if k != "correct_answer"}

    return ResponseModel(
        message=f"Alarm re-ringing! New {difficulty}-level challenge generated.",
        data={
            "session_id": session_id,
            "challenge": challenge_payload,
            "difficulty": difficulty,
            "snooze_count": session.get("snooze_count", 0),
            "time_penalty_seconds": session.get("time_penalty_seconds", 0),
            "current_streak": session.get("current_streak", 0),
            "required_streak": session.get("required_streak", 1),
            "time_limit_seconds": session.get("time_limit_seconds", 60),
            "status": session["status"],
        },
    )


@router.get("/active", response_model=ResponseModel[dict | None])
def get_active_snooze(current_user: User = Depends(get_current_user)):
    """
    Returns the active snoozed session for the current user along with remaining TTL.
    Uses per-user pointer key `user_active_session:{user_id}` with non-blocking `scan_iter` fallback.
    """
    user_id_str = str(current_user.id)
    try:
        # 1. Fast O(1) lookup via per-user active session pointer
        ptr_session_id = redis_client.get_user_active_session_id(user_id_str)
        if isinstance(ptr_session_id, str) and ptr_session_id:
            session = redis_client.get_session(ptr_session_id)
            if (
                session
                and session.get("user_id") == user_id_str
                and session.get("status") == AlarmState.SNOOZED.value
            ):
                return ResponseModel(
                    message="Active snoozed session found",
                    data=_build_active_snooze_payload(ptr_session_id, session),
                )

        # 2. Non-blocking scan_iter fallback
        keys = list(redis_client.r.scan_iter("session:*"))
        if not keys and not isinstance(redis_client.r, redis_pkg.Redis):
            # Compatibility fallback for unit test mocks that only stub r.keys()
            keys = list(redis_client.r.keys("session:*"))

        for key in keys:
            if not isinstance(key, str):
                continue
            session_id = key.replace("session:", "", 1)
            session = redis_client.get_session(session_id)
            if (
                session
                and session.get("user_id") == user_id_str
                and session.get("status") == AlarmState.SNOOZED.value
            ):
                return ResponseModel(
                    message="Active snoozed session found",
                    data=_build_active_snooze_payload(session_id, session),
                )
    except Exception as e:
        logger.error(f"Error checking active snooze session: {e}")

    return ResponseModel(message="No active snoozed session", data=None)