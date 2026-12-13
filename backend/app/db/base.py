from app.db.session import Base
from app.models.user import User, UserProfile, Role, CoachClient, CoachStatus, CoachAdvice
from app.models.alarm import Alarm
from app.models.challenge_history import UserChallengeHistory
from app.models.telemetry import SolveTelemetry

# Import all models here so Alembic / SQLAlchemy metadata recognizes them