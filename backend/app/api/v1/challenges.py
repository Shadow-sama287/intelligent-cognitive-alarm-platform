import logging
import random
from typing import Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.v1.verify import normalize_answer
from app.db.session import get_db
from app.models.challenge import (
    CANONICAL_CATEGORIES,
    normalize_category,
    normalize_difficulty,
)
from app.models.user import User
from app.schemas.common import ResponseModel
from app.services.challenge_service import challenge_service

logger = logging.getLogger(__name__)
router = APIRouter()


class GenerateChallengeRequest(BaseModel):
    category: str = "math"
    difficulty: str = "medium"


class PracticeVerifyRequest(BaseModel):
    user_answer: str
    correct_answer: str


class PracticeVerifyResponse(BaseModel):
    is_correct: bool
    normalized_user: str
    normalized_expected: str


@router.get("/random", response_model=ResponseModel[dict])
def get_random_challenge(
    category: Optional[str] = Query(None),
    difficulty: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    selected_category = (
        normalize_category(category, default=None)
        or random.choice(CANONICAL_CATEGORIES)
    )
    profile_diff = (
        current_user.profile.difficulty_preference
        if current_user.profile and current_user.profile.difficulty_preference
        else "medium"
    )
    user_diff = normalize_difficulty(difficulty, default=None) or normalize_difficulty(profile_diff, default="medium")

    challenge = challenge_service.generate_challenge(
        db=db,
        user_id=str(current_user.id),
        category=selected_category,
        difficulty=user_diff,
    )
    return ResponseModel(message="Challenge fetched successfully", data=challenge)


@router.post("/generate", response_model=ResponseModel[dict])
def generate_practice_challenge(
    payload: GenerateChallengeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    challenge = challenge_service.generate_challenge(
        db=db,
        user_id=str(current_user.id),
        category=payload.category,
        difficulty=payload.difficulty,
    )
    return ResponseModel(message="Dynamic challenge generated", data=challenge)


@router.post("/practice/verify", response_model=ResponseModel[PracticeVerifyResponse])
def verify_practice_answer(
    payload: PracticeVerifyRequest,
    current_user: User = Depends(get_current_user),
):
    normalized_user = normalize_answer(payload.user_answer)
    normalized_expected = normalize_answer(payload.correct_answer)
    is_correct = normalized_user == normalized_expected

    return ResponseModel(
        message="Correct!" if is_correct else "Incorrect answer. Try again!",
        data=PracticeVerifyResponse(
            is_correct=is_correct,
            normalized_user=normalized_user,
            normalized_expected=normalized_expected,
        ),
    )