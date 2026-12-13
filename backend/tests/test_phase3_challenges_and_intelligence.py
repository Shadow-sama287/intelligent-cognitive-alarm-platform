from datetime import datetime, timedelta, timezone
from unittest.mock import patch, MagicMock
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import app
from app.db.session import Base, get_db
from app.models.user import User, UserProfile, Role
from app.models.challenge_history import UserChallengeHistory
from app.models.telemetry import SolveTelemetry
from app.core.security import get_password_hash, create_access_token
from app.models.challenge import CANONICAL_CATEGORIES, CANONICAL_DIFFICULTIES
from app.services.generators.fallback_gen import fallback_gen
from app.api.v1.verify import normalize_answer
from app.services.habit_service import HabitScoringService
from app.ml.recommendation_engine import recommendation_engine
from app.ml.anomaly_detector import anomaly_detector


SQLALCHEMY_TEST_URL = "sqlite://"
engine = create_engine(
    SQLALCHEMY_TEST_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture()
def db_session():
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(db_session):
    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    c = TestClient(app)
    try:
        yield c
    finally:
        app.dependency_overrides.clear()


def _create_user(db, email: str = "phase3@example.com") -> User:
    user = User(
        email=email,
        hashed_password=get_password_hash("Password123!"),
        full_name="Phase3 User",
        role=Role.USER,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    profile = UserProfile(user_id=user.id, preferred_wake_time="00:05", time_zone="UTC")
    db.add(profile)
    db.commit()
    return user


def test_fallback_gen_all_8_categories_x_5_tiers():
    assert len(CANONICAL_CATEGORIES) == 8
    assert len(CANONICAL_DIFFICULTIES) == 5

    for cat in CANONICAL_CATEGORIES:
        for diff in CANONICAL_DIFFICULTIES:
            ch = fallback_gen.generate(cat, diff)
            assert ch["category"] == cat
            assert ch["difficulty"] == diff
            assert ch["prompt"]
            assert ch["correct_answer"]
            assert ch["source"] == "procedural"
            if cat == "stroop":
                assert ch.get("word") and ch.get("ink_color") and ch.get("ink_hex")
                assert ch["ink_color"] in ch.get("options", [])
            elif cat == "memory":
                assert ch.get("sequence") and ch.get("memorize_seconds") and ch.get("hidden_prompt")
            elif cat == "word":
                assert ch.get("scrambled_word") and ch.get("letters")


def test_normalize_answer_edge_cases():
    assert normalize_answer("  The Clock! ") == "clock"
    assert normalize_answer("42.0") == "42"
    assert normalize_answer("2:30") == "2:30"
    assert normalize_answer("3rd") == "3rd"
    assert normalize_answer(None) == ""
    assert normalize_answer("9" * 400) != normalize_answer("8" * 400)


def test_practice_verify_and_generate_endpoints(client, db_session):
    user = _create_user(db_session)
    token = create_access_token(subject=user.id)
    headers = {"Authorization": f"Bearer {token}"}

    # Generate stroop challenge
    with patch("app.services.challenge_service.llm_gen.generate", return_value=None), \
         patch("app.services.challenge_service.challenge_service.get_random_challenge", return_value=None):
        gen_res = client.post(
            "/api/v1/challenges/generate",
            json={"category": "stroop", "difficulty": "hard"},
            headers=headers,
        )
        assert gen_res.status_code == 200
        data = gen_res.json()["data"]
        assert data["category"] == "stroop"
        assert data["ink_hex"].startswith("#")

    # Practice verify does not write to UserChallengeHistory
    ver_res = client.post(
        "/api/v1/challenges/practice/verify",
        json={"user_answer": "  A Towel! ", "correct_answer": "towel"},
        headers=headers,
    )
    assert ver_res.status_code == 200
    assert ver_res.json()["data"]["is_correct"] is True
    assert db_session.query(UserChallengeHistory).count() == 0


def test_offline_telemetry_batch_syncs_into_challenge_history(client, db_session):
    user = _create_user(db_session, "offline@example.com")
    token = create_access_token(subject=user.id)

    payload = [
        {
            "category": "math",
            "difficulty": "medium",
            "solve_time_seconds": 14.5,
            "attempts": 1,
            "snooze_count": 0,
            "timestamp": "2026-12-12T06:30:00Z",
        }
    ]
    with patch("app.api.v1.telemetry.redis_client") as mock_redis:
        mock_redis.r = MagicMock()
        res = client.post(
            "/api/v1/telemetry/batch",
            json=payload,
            headers={"Authorization": f"Bearer {token}"},
        )
    assert res.status_code == 200
    assert db_session.query(SolveTelemetry).count() == 1
    assert db_session.query(UserChallengeHistory).count() == 1


def test_midnight_wraparound_consistency_and_recommendation_breakdown(db_session):
    user = _create_user(db_session, "midnight@example.com")
    # Preferred wake time is 00:05; solve at 23:55 (10 min diff, NOT 1430 min!)
    db_session.add(
        UserChallengeHistory(
            user_id=str(user.id),
            category="math",
            difficulty="medium",
            prompt="2+2",
            correct_answer="4",
            time_taken_seconds=10.0,
            attempts=1,
            solved_at=datetime(2026, 12, 12, 23, 55, 0),
        )
    )
    db_session.commit()

    adherence = HabitScoringService.calculate_sleep_adherence(db_session, user.id)
    assert adherence >= 85.0

    recs = recommendation_engine.generate_recommendations(
        {"snooze_penalty": 30.0, "success_rate": 40.0, "wake_consistency": 45.0},
        [],
    )
    assert len(recs) >= 2


def test_anomaly_detector_detects_snooze_spike():
    now = datetime.utcnow()
    records = []
    # Baseline: 15 days ago..5 days ago with 0 snoozes
    for d in range(5, 20):
        records.append({"snooze_count": 0, "solve_time_seconds": 15.0, "created_at": now - timedelta(days=d)})
    # Recent 3 days: heavy snoozing (4 snoozes/day)
    for d in range(0, 3):
        records.append({"snooze_count": 4, "solve_time_seconds": 18.0, "created_at": now - timedelta(days=d)})

    result = anomaly_detector.detect_from_records(records)
    assert result["has_anomalies"] is True
    assert any(a["type"] == "snooze_spike" for a in result["anomalies"])
