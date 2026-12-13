import logging
from fastapi import APIRouter
from fastapi.responses import JSONResponse
from sqlalchemy import text
from app.schemas.common import ResponseModel, HealthResponse
from app.db.session import SessionLocal
from app.db.mongo import mongo_client
from app.db.redis import redis_client

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/health", response_model=ResponseModel[HealthResponse])
def health_check():
    postgres_status = "connected"
    mongodb_status = "connected"
    redis_status = "connected"

    # 1. PostgreSQL check
    db = None
    try:
        db = SessionLocal()
        db.execute(text("SELECT 1"))
    except Exception as e:
        logger.warning(f"PostgreSQL health check failed: {e}")
        postgres_status = "disconnected"
    finally:
        if db is not None:
            db.close()

    # 2. MongoDB check
    try:
        mongo_client.client.admin.command("ping")
    except Exception as e:
        logger.warning(f"MongoDB health check failed: {e}")
        mongodb_status = "disconnected"

    # 3. Redis check
    try:
        if not redis_client.r.ping():
            redis_status = "disconnected"
    except Exception as e:
        logger.warning(f"Redis health check failed: {e}")
        redis_status = "disconnected"

    all_ok = (
        postgres_status == "connected"
        and mongodb_status == "connected"
        and redis_status == "connected"
    )

    payload = ResponseModel(
        success=all_ok,
        message="System operating normally" if all_ok else "One or more backing services are degraded",
        data=HealthResponse(
            status="online" if all_ok else "degraded",
            postgres=postgres_status,
            mongodb=mongodb_status,
            redis=redis_status,
        ),
    )

    if not all_ok:
        return JSONResponse(status_code=503, content=payload.model_dump())

    return payload