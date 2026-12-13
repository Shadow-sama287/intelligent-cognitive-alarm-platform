import json
import logging
from typing import Optional

from google import genai
from google.genai import types
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.challenge import (
    CANONICAL_CATEGORIES,
    normalize_category,
    normalize_difficulty,
)
from app.models.challenge_history import UserChallengeHistory

logger = logging.getLogger(__name__)

DEFAULT_GEMINI_MODEL = "gemini-2.5-flash-lite"
GEMINI_HTTP_TIMEOUT_MS = 10_000


class LLMChallengeGenerator:
    def __init__(self):
        self.client: Optional[object] = None
        self._client_api_key: Optional[str] = None
        self.model_name: str = (
            getattr(settings, "GEMINI_MODEL", None) or DEFAULT_GEMINI_MODEL
        )
        self.categories = list(CANONICAL_CATEGORIES)

    def _get_model_name(self) -> str:
        return getattr(settings, "GEMINI_MODEL", None) or self.model_name or DEFAULT_GEMINI_MODEL

    def _get_client(self):
        api_key = (getattr(settings, "GEMINI_API_KEY", None) or "").strip()
        if not api_key:
            raise ValueError("GEMINI_API_KEY is not configured")
        if self.client is None or self._client_api_key != api_key:
            self.client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(timeout=GEMINI_HTTP_TIMEOUT_MS),
            )
            self._client_api_key = api_key
        return self.client

    def generate(
        self,
        db: Optional[Session],
        user_id: str,
        difficulty: str = "medium",
        category: str = "math",
    ) -> dict:
        cat = normalize_category(category, default="math") or "math"
        diff = normalize_difficulty(difficulty, default="medium") or "medium"

        # Fetch last 10 solved challenges to prevent repeats (best-effort)
        avoid_prompts = []
        if db is not None and user_id:
            try:
                recent_history = (
                    db.query(UserChallengeHistory)
                    .filter(
                        UserChallengeHistory.user_id == str(user_id),
                        UserChallengeHistory.category == cat,
                    )
                    .order_by(UserChallengeHistory.solved_at.desc())
                    .limit(10)
                    .all()
                )
                avoid_prompts = [h.prompt for h in recent_history if getattr(h, "prompt", None)]
            except Exception as exc:
                logger.warning(f"Could not fetch recent challenge history for {user_id}: {exc}")

        avoid_instruction = (
            f"Do NOT generate any of these exact questions: {avoid_prompts}"
            if avoid_prompts
            else ""
        )

        prompt = f"""
        Generate a unique cognitive challenge for an alarm clock app.
        Category: {cat}
        Difficulty: {diff} (Scale: beginner, easy, medium, hard, expert)
        {avoid_instruction}

        Guidelines by category:
        - 'math': mental arithmetic or algebra with a single numeric answer.
        - 'logic': short deductive reasoning puzzle with 4 concise options.
        - 'memory': provide a short sequence of digits/letters to memorize.
        - 'stroop': color-word interference challenge where the user identifies the ink color rather than the written word.
        - 'word': word scramble puzzle with a single English word as the answer.
        - 'pattern': number sequence puzzle asking for the next number.
        - 'riddles': concise classic-style riddle with a single-word answer.
        - 'trivia': general knowledge multiple-choice question with 4 options.
        """

        client = self._get_client()
        model_name = self._get_model_name()
        response = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "title": types.Schema(type=types.Type.STRING),
                        "prompt": types.Schema(
                            type=types.Type.STRING,
                            description="The puzzle question",
                        ),
                        "correct_answer": types.Schema(
                            type=types.Type.STRING,
                            description="The exact string expected as answer",
                        ),
                        "time_limit_seconds": types.Schema(type=types.Type.INTEGER),
                        "hints": types.Schema(
                            type=types.Type.ARRAY,
                            items=types.Schema(type=types.Type.STRING),
                        ),
                        "options": types.Schema(
                            type=types.Type.ARRAY,
                            items=types.Schema(type=types.Type.STRING),
                        ),
                    },
                    required=["title", "prompt", "correct_answer", "time_limit_seconds"],
                ),
            ),
        )

        data = json.loads(response.text)
        data["category"] = cat
        data["difficulty"] = diff
        data.setdefault("hints", [])
        data["source"] = "ai"
        data["content_data"] = {"generated_by": "gemini", "model": model_name}
        return data


llm_gen = LLMChallengeGenerator()
