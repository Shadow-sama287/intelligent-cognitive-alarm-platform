import logging
import random
import uuid
from typing import Any, Dict, Optional

from pymongo.errors import AutoReconnect, NetworkTimeout, ServerSelectionTimeoutError

from app.db.mongo import mongo_client
from app.models.challenge import (
    CATEGORY_ALIASES,
    normalize_category,
    normalize_difficulty,
)
from app.services.generators.fallback_gen import fallback_gen
from app.services.generators.llm_gen import llm_gen

logger = logging.getLogger(__name__)


class ChallengeService:
    def __init__(self):
        self.collection = mongo_client.get_collection("challenges")

    @staticmethod
    def _normalize_filter(value: Optional[str]) -> Optional[str]:
        if value is None:
            return None

        normalized = str(value).strip().lower()
        if not normalized or normalized == "any":
            return None

        return normalized

    @classmethod
    def _normalize_category_filter(cls, value: Optional[str]) -> Optional[str]:
        normalized = cls._normalize_filter(value)
        if normalized is None:
            return None
        return CATEGORY_ALIASES.get(normalized, normalized)

    @staticmethod
    def _has_required_ui_fields(challenge: Optional[Dict[str, Any]], category: str) -> bool:
        if not isinstance(challenge, dict):
            return False
        if not challenge.get("prompt") or challenge.get("correct_answer") is None:
            return False
        if category == "stroop":
            return bool(
                challenge.get("word")
                and challenge.get("ink_color")
                and challenge.get("ink_hex")
                and isinstance(challenge.get("options"), list)
                and len(challenge["options"]) >= 2
            )
        if category == "memory":
            return bool(challenge.get("sequence") and challenge.get("memorize_seconds"))
        if category == "word":
            return bool(challenge.get("scrambled_word") and challenge.get("letters"))
        return True

    def _sample_one(self, query: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        if hasattr(self.collection, "aggregate"):
            try:
                pipeline = []
                if query:
                    pipeline.append({"$match": query})
                pipeline.append({"$sample": {"size": 1}})
                docs = list(self.collection.aggregate(pipeline))
                if docs:
                    return dict(docs[0])
                return None
            except (ServerSelectionTimeoutError, NetworkTimeout, AutoReconnect):
                raise
            except Exception as exc:
                logger.warning(f"MongoDB $sample failed, falling back to find(): {exc}")

        challenges = list(self.collection.find(query))
        if not challenges:
            return None
        return dict(random.choice(challenges))

    def get_random_challenge(
        self,
        category: Optional[str] = None,
        difficulty: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        normalized_category = self._normalize_category_filter(category)
        normalized_difficulty = self._normalize_filter(difficulty)

        query: Dict[str, Any] = {}
        if normalized_category:
            query["category"] = normalized_category
        if normalized_difficulty:
            query["difficulty"] = normalized_difficulty

        selected = self._sample_one(query)

        # Fallback to category-only if difficulty match yields 0 results
        if not selected and normalized_difficulty:
            fallback_query = {k: v for k, v in query.items() if k != "difficulty"}
            selected = self._sample_one(fallback_query)

        # NEVER return a wrong-category document when a specific category was requested.
        # Only fall back to any document when no category filter was provided.
        if not selected and not normalized_category:
            selected = self._sample_one({})

        if not selected:
            return None

        if "_id" in selected:
            selected["_id"] = str(selected["_id"])
        selected.setdefault("source", "bank")
        selected.setdefault("hints", [])
        return selected

    def generate_challenge(
        self,
        db: Optional[Any] = None,
        user_id: Optional[str] = None,
        category: Optional[str] = "math",
        difficulty: Optional[str] = "medium",
    ) -> Dict[str, Any]:
        """Unified challenge pipeline: LLM -> same-category MongoDB -> procedural fallback."""
        cat = normalize_category(category, default="math") or "math"
        diff = normalize_difficulty(difficulty, default="medium") or "medium"

        # 1. Try LLM generation (when DB + user context are available)
        if db is not None and user_id is not None:
            try:
                challenge = llm_gen.generate(
                    db=db,
                    user_id=str(user_id),
                    difficulty=diff,
                    category=cat,
                )
                if self._has_required_ui_fields(challenge, cat):
                    challenge.setdefault("_id", f"gen-{uuid.uuid4()}")
                    challenge["category"] = cat
                    challenge["difficulty"] = diff
                    challenge.setdefault("time_limit_seconds", 60)
                    challenge.setdefault("hints", [])
                    challenge["source"] = "ai"
                    return challenge
            except Exception as exc:
                logger.info(f"LLM challenge generation unavailable for {cat}/{diff}, falling back: {exc}")

        # 2. Try same-category MongoDB bank
        try:
            bank_challenge = self.get_random_challenge(category=cat, difficulty=diff)
            if bank_challenge and self._has_required_ui_fields(bank_challenge, cat):
                bank_challenge.setdefault("_id", f"bank-{uuid.uuid4()}")
                bank_challenge["category"] = cat
                bank_challenge.setdefault("difficulty", diff)
                bank_challenge.setdefault("time_limit_seconds", 60)
                bank_challenge.setdefault("hints", [])
                bank_challenge["source"] = "bank"
                return bank_challenge
        except Exception as exc:
            logger.warning(f"MongoDB challenge lookup failed for {cat}/{diff}, falling back: {exc}")

        # 3. Guaranteed procedural fallback across all 8 categories x 5 tiers
        fallback = fallback_gen.generate(category=cat, difficulty=diff)
        fallback.setdefault("_id", f"fallback-{uuid.uuid4()}")
        fallback["source"] = "procedural"
        return fallback


challenge_service = ChallengeService()
