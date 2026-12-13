import json
import logging
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.db.redis import redis_client
from app.db.session import get_db
from app.schemas.common import ResponseModel
from app.api.deps import get_current_user
from app.models.user import User
from app.services.habit_service import habit_service
from app.ml.recommendation_engine import recommendation_engine
from app.ml.anomaly_detector import anomaly_detector
from app.services.telemetry_service import telemetry_service

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/summary", response_model=ResponseModel[dict])
def get_analytics_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    score_data = habit_service.calculate_habit_score(current_user.id, db=db)
    return ResponseModel(message="Analytics summary retrieved", data=score_data)


@router.get("/recommendations", response_model=ResponseModel[list])
def get_recommendations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cache_key = f"recommendations:{current_user.id}"
    try:
        cached = redis_client.r.get(cache_key)
        if cached:
            return ResponseModel(message="Cached recommendations fetched", data=json.loads(cached))
    except Exception as e:
        logger.debug(f"Redis cache read skipped for recommendations: {e}")

    score_data = habit_service.calculate_habit_score(current_user.id, db=db)
    history = telemetry_service.get_user_solve_history(
        current_user.id,
        limit=10
    )

    anomalies = []
    try:
        anomaly_data = anomaly_detector.detect_user_anomalies(current_user.id, db=db)
        anomalies = anomaly_data.get("anomalies", [])
    except Exception as e:
        logger.warning(f"Anomaly detection skipped in recommendations: {e}")

    recommendations = recommendation_engine.generate_recommendations(
        score_data.get("breakdown", {}),
        history,
        anomalies=anomalies,
    )

    # Cache for 1 hour
    try:
        redis_client.r.setex(cache_key, 3600, json.dumps(recommendations))
    except Exception as e:
        logger.debug(f"Redis cache write skipped for recommendations: {e}")

    return ResponseModel(message="Recommendations generated", data=recommendations)


@router.get("/anomalies", response_model=ResponseModel[dict])
def get_analytics_anomalies(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    anomaly_data = anomaly_detector.detect_user_anomalies(current_user.id, db=db)
    return ResponseModel(message="Anomaly analysis completed", data=anomaly_data)


@router.get("/trends", response_model=ResponseModel[list])
def get_analytics_trends(
    days: int = 30,
    current_user: User = Depends(get_current_user)
):
    trends = telemetry_service.get_daily_trends(current_user.id, days=days)
    return ResponseModel(message="Analytics trends retrieved", data=trends)


@router.get("/category-performance", response_model=ResponseModel[list])
def get_category_performance(
    days: int = 30,
    current_user: User = Depends(get_current_user)
):
    perf = telemetry_service.get_category_performance(current_user.id, days=days)
    return ResponseModel(message="Category performance retrieved", data=perf)
