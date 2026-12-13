import enum
from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class ChallengeCategory(str, enum.Enum):
    MATH = "math"
    LOGIC = "logic"
    MEMORY = "memory"
    STROOP = "stroop"
    WORD = "word"
    PATTERN = "pattern"
    RIDDLES = "riddles"
    TRIVIA = "trivia"


class DifficultyLevel(str, enum.Enum):
    BEGINNER = "beginner"
    EASY = "easy"
    MEDIUM = "medium"
    HARD = "hard"
    EXPERT = "expert"


CANONICAL_CATEGORIES = tuple(c.value for c in ChallengeCategory)
CANONICAL_DIFFICULTIES = tuple(d.value for d in DifficultyLevel)

CATEGORY_ALIASES: Dict[str, str] = {
    "riddle": ChallengeCategory.RIDDLES.value,
    "word_game": ChallengeCategory.WORD.value,
    "wordgame": ChallengeCategory.WORD.value,
    "word_scramble": ChallengeCategory.WORD.value,
    "scramble": ChallengeCategory.WORD.value,
    "quiz": ChallengeCategory.TRIVIA.value,
}


def normalize_category(category: Optional[str], default: Optional[str] = "math") -> Optional[str]:
    """Normalize a category string (including legacy aliases) to a canonical category."""
    if category is None:
        return default
    cleaned = str(category).strip().lower()
    if not cleaned or cleaned == "any":
        return default
    mapped = CATEGORY_ALIASES.get(cleaned, cleaned)
    if mapped in CANONICAL_CATEGORIES:
        return mapped
    return default


def normalize_difficulty(difficulty: Optional[str], default: Optional[str] = "medium") -> Optional[str]:
    """Normalize a difficulty string to one of the 5 canonical difficulty tiers."""
    if difficulty is None:
        return default
    cleaned = str(difficulty).strip().lower()
    if not cleaned or cleaned == "any":
        return default
    if cleaned in CANONICAL_DIFFICULTIES:
        return cleaned
    return default


class CognitiveChallengeModel(BaseModel):
    title: str
    category: ChallengeCategory
    difficulty: DifficultyLevel
    time_limit_seconds: int = 60
    prompt: str
    content_data: Dict[str, Any] = Field(default_factory=dict)
    correct_answer: str
    hints: List[str] = Field(default_factory=list)
    options: Optional[List[str]] = None
    tags: List[str] = Field(default_factory=list)
    source: str = "bank"
    created_at: datetime = Field(default_factory=datetime.utcnow)
