import logging
from fastapi import Request, HTTPException
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from app.db.redis import redis_client

logger = logging.getLogger(__name__)

DEFAULT_RATE_LIMIT = 120
DEFAULT_WINDOW_SECONDS = 60
EXEMPT_PATHS = {"/", "/api/v1/health", "/api/v1/openapi.json", "/docs", "/openapi.json", "/redoc"}


def _get_client_ip(request: Request) -> str:
    forwarded_for = request.headers.get("x-forwarded-for") or request.headers.get("X-Forwarded-For")
    if forwarded_for:
        first_ip = forwarded_for.split(",")[0].strip()
        if first_ip:
            return first_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _check_rate_limit(client_ip: str, limit: int = DEFAULT_RATE_LIMIT, window_seconds: int = DEFAULT_WINDOW_SECONDS) -> bool:
    """
    Returns True if allowed, False if rate limit exceeded.
    Sets EXPIRE only on count == 1 (fixed window) and fails open on Redis errors.
    """
    key = f"rate_limit:{client_ip}"
    try:
        count = redis_client.r.incr(key)
        if count == 1:
            redis_client.r.expire(key, window_seconds)
        return count <= limit
    except Exception as e:
        logger.warning(f"Rate limiter Redis error (failing open): {e}")
        return True


async def rate_limiter(request: Request):
    client_ip = _get_client_ip(request)
    if not _check_rate_limit(client_ip):
        raise HTTPException(status_code=429, detail="Rate limit exceeded. Try again in 1 minute.")


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, limit: int = DEFAULT_RATE_LIMIT, window_seconds: int = DEFAULT_WINDOW_SECONDS):
        super().__init__(app)
        self.limit = limit
        self.window_seconds = window_seconds

    async def dispatch(self, request: Request, call_next):
        if request.method == "OPTIONS" or request.url.path in EXEMPT_PATHS:
            return await call_next(request)

        client_ip = _get_client_ip(request)
        if not _check_rate_limit(client_ip, limit=self.limit, window_seconds=self.window_seconds):
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Try again in 1 minute."},
            )

        return await call_next(request)