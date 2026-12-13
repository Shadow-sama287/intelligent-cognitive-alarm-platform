import redis
import json
from app.core.config import settings

class RedisClient:
    def __init__(self):
        self.r = redis.Redis.from_url(
            settings.REDIS_URL,
            decode_responses=True,
            socket_connect_timeout=1,
            socket_timeout=1,
        )

    def set_session(self, session_id: str, data: dict, ttl_seconds: int = 300):
        self.r.setex(f"session:{session_id}", ttl_seconds, json.dumps(data))
        user_id = data.get("user_id")
        if user_id:
            self.r.setex(f"user_active_session:{user_id}", ttl_seconds, session_id)

    def get_session(self, session_id: str) -> dict | None:
        val = self.r.get(f"session:{session_id}")
        return json.loads(val) if val else None

    def get_user_active_session_id(self, user_id: str) -> str | None:
        val = self.r.get(f"user_active_session:{user_id}")
        return val if isinstance(val, str) and val else None

    def delete_session(self, session_id: str):
        session = self.get_session(session_id)
        self.r.delete(f"session:{session_id}")
        if session and session.get("user_id"):
            ptr_key = f"user_active_session:{session['user_id']}"
            current_ptr = self.r.get(ptr_key)
            if current_ptr == session_id:
                self.r.delete(ptr_key)

redis_client = RedisClient()