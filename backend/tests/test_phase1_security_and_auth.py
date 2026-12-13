import uuid
from unittest.mock import patch, MagicMock
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import app
from app.db.session import Base, get_db
from app.models.user import User, UserProfile, Role, CoachClient, CoachStatus
from app.core.security import get_password_hash, create_access_token, create_refresh_token
from app.core.config import Settings


# In-memory SQLite engine for isolated API tests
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


def _create_user(db, email: str, password: str = "Password123!", role: Role = Role.USER, is_active: bool = True) -> User:
    user = User(
        email=email,
        hashed_password=get_password_hash(password),
        full_name=email.split("@")[0],
        role=role,
        is_active=is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    profile = UserProfile(user_id=user.id)
    db.add(profile)
    db.commit()
    return user


def test_production_secret_key_guard():
    with pytest.raises(ValueError, match="SECRET_KEY must be set"):
        Settings(ENVIRONMENT="production", SECRET_KEY="dev-secret-key")
    prod = Settings(ENVIRONMENT="production", SECRET_KEY="super-strong-prod-secret")
    assert prod.SECRET_KEY == "super-strong-prod-secret"


def test_register_ignores_role_and_enforces_password_length(client):
    # Short password rejected with 422
    res_short = client.post(
        "/api/v1/auth/register",
        json={"email": "short@example.com", "full_name": "Short", "password": "123"},
    )
    assert res_short.status_code == 422

    # Attempting to self-register as ADMIN must always create Role.USER
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "attacker@example.com",
            "full_name": "Attacker",
            "password": "StrongPassword123",
            "role": "ADMIN",
        },
    )
    assert res.status_code == 200
    assert res.json()["data"]["role"] == "USER"


def test_login_refresh_and_token_type_isolation(client, db_session):
    user = _create_user(db_session, "alice@example.com", "Password123!")

    # Form-encoded login returns access + refresh tokens
    login_res = client.post(
        "/api/v1/auth/login",
        data={"username": "alice@example.com", "password": "Password123!"},
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    assert login_res.status_code == 200
    tokens = login_res.json()
    assert "access_token" in tokens
    assert "refresh_token" in tokens

    # Access token works on /auth/me
    me_res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["data"]["id"] == str(user.id)

    # Refresh token MUST NOT work as an access token
    bad_me = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {tokens['refresh_token']}"},
    )
    assert bad_me.status_code == 401

    # Access token MUST NOT work on /auth/refresh
    bad_refresh = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["access_token"]},
    )
    assert bad_refresh.status_code == 401

    # Valid refresh token issues new tokens
    ref_res = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )
    assert ref_res.status_code == 200
    assert "access_token" in ref_res.json()
    assert "refresh_token" in ref_res.json()


def test_inactive_user_blocked_everywhere(client, db_session):
    user = _create_user(db_session, "banned@example.com", "Password123!", is_active=False)

    # Blocked at login
    login_res = client.post(
        "/api/v1/auth/login",
        data={"username": "banned@example.com", "password": "Password123!"},
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    assert login_res.status_code == 403

    # Blocked at /auth/me with pre-existing access token
    access = create_access_token(subject=user.id)
    me_res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {access}"})
    assert me_res.status_code == 403

    # Blocked at /auth/refresh with pre-existing refresh token
    refresh = create_refresh_token(subject=user.id)
    ref_res = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh})
    assert ref_res.status_code == 403


def test_snooze_idor_and_active_session_strips_answer(client, db_session):
    owner = _create_user(db_session, "owner@example.com")
    other = _create_user(db_session, "other@example.com")
    owner_token = create_access_token(subject=owner.id)
    other_token = create_access_token(subject=other.id)

    fake_session = {
        "user_id": str(owner.id),
        "status": "snoozed",
        "difficulty": "medium",
        "snooze_count": 1,
        "correct_answer": "42",
    }

    with patch("app.api.v1.snooze.redis_client") as mock_redis:
        mock_redis.get_session.return_value = dict(fake_session)
        mock_redis.r = MagicMock()
        mock_redis.r.keys.return_value = ["session:abc123"]
        mock_redis.r.ttl.return_value = 120

        # Other user cannot snooze owner's session
        idor_res = client.post(
            "/api/v1/sessions/snooze?session_id=abc123",
            headers={"Authorization": f"Bearer {other_token}"},
        )
        assert idor_res.status_code == 403

        # Owner's /sessions/active must strip correct_answer
        active_res = client.get(
            "/api/v1/sessions/active",
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        assert active_res.status_code == 200
        data = active_res.json()["data"]
        assert "correct_answer" not in data
        assert data["ttl_seconds"] == 120


def test_coach_idor_protections(client, db_session):
    coach = _create_user(db_session, "coach@example.com", role=Role.COACH)
    other_coach = _create_user(db_session, "coach2@example.com", role=Role.COACH)
    victim = _create_user(db_session, "victim@example.com", role=Role.USER)
    coach_token = create_access_token(subject=coach.id)

    # Create a link between other_coach and victim
    other_link = CoachClient(
        coach_id=other_coach.id,
        client_id=victim.id,
        status=CoachStatus.ACCEPTED,
    )
    db_session.add(other_link)
    db_session.commit()
    db_session.refresh(other_link)

    # Unlinked coach cannot export victim's report
    pdf_res = client.get(
        f"/api/v1/reports/export/pdf?user_id={victim.id}",
        headers={"Authorization": f"Bearer {coach_token}"},
    )
    assert pdf_res.status_code == 403

    # Unlinked coach cannot view victim's telemetry
    tel_res = client.get(
        f"/api/v1/coach/clients/{victim.id}/telemetry",
        headers={"Authorization": f"Bearer {coach_token}"},
    )
    assert tel_res.status_code == 403

    # Unlinked coach cannot send advice to victim
    adv_res = client.post(
        "/api/v1/coach/advice",
        json={"client_id": str(victim.id), "message": "Hello"},
        headers={"Authorization": f"Bearer {coach_token}"},
    )
    assert adv_res.status_code == 403

    # Unlinked coach cannot delete other_coach's link by link ID
    del_res = client.delete(
        f"/api/v1/coach/clients/{other_link.id}",
        headers={"Authorization": f"Bearer {coach_token}"},
    )
    assert del_res.status_code == 404
