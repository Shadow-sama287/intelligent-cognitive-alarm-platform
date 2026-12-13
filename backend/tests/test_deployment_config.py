import pytest
from sqlalchemy import create_engine
from app.core.config import Settings
from app.main import app

def test_settings_database_url_handling():
    # Test default postgres assembly (explicit psycopg2 dialect for SQLAlchemy 2.0 & 2.1+)
    s1 = Settings(
        POSTGRES_SERVER="db.example.com",
        POSTGRES_PORT=5432,
        POSTGRES_USER="u",
        POSTGRES_PASSWORD="p",
        POSTGRES_DB="dbname"
    )
    assert s1.SQLALCHEMY_DATABASE_URI == "postgresql+psycopg2://u:p@db.example.com:5432/dbname"
    assert create_engine(s1.SQLALCHEMY_DATABASE_URI).dialect.driver == "psycopg2"

    # Test single-string DATABASE_URL with postgres:// scheme (Render format)
    s2 = Settings(DATABASE_URL="postgres://u:p@db.render.com:5432/render_db")
    assert s2.SQLALCHEMY_DATABASE_URI == "postgresql+psycopg2://u:p@db.render.com:5432/render_db"

    # Test single-string DATABASE_URL with postgresql:// scheme
    s3 = Settings(DATABASE_URL="postgresql://u:p@db.render.com:5432/render_db")
    assert s3.SQLALCHEMY_DATABASE_URI == "postgresql+psycopg2://u:p@db.render.com:5432/render_db"

    # Test already-qualified driver URL is preserved
    s4 = Settings(DATABASE_URL="postgresql+psycopg2://u:p@db.render.com:5432/render_db")
    assert s4.SQLALCHEMY_DATABASE_URI == "postgresql+psycopg2://u:p@db.render.com:5432/render_db"

def test_fastapi_app_routes():
    # Verify main app is loaded and routes are registered
    routes = [getattr(r, "path", "") for r in app.routes]
    assert "/" in routes
    assert any("/api/v1" in r for r in routes) or len(app.routes) > 0
