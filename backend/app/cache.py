import json
import logging
from typing import Any

import redis

from app.config import get_settings

logger = logging.getLogger(__name__)

_client: Any = None
_client_initialized = False


def get_redis_client() -> Any | None:
    global _client, _client_initialized
    if _client_initialized:
        return _client
    _client_initialized = True
    url = (get_settings().redis_url or "").strip()
    if not url:
        _client = None
        return None
    try:
        client = redis.Redis.from_url(
            url,
            decode_responses=True,
            socket_connect_timeout=2.5,
            socket_timeout=2.5,
        )
        _client = client
    except Exception as exc:
        logger.warning("Redis client initialization failed; running without cache: %s", exc)
        _client = None
    return _client


def set_cache_client_for_tests(client: Any | None) -> None:
    global _client, _client_initialized
    _client = client
    _client_initialized = True


def reset_cache_client() -> None:
    global _client, _client_initialized
    _client = None
    _client_initialized = False


def redis_status() -> str:
    url = (get_settings().redis_url or "").strip()
    if not url and not _client_initialized:
        return "disabled"
    client = get_redis_client()
    if client is None:
        return "disabled"
    try:
        client.ping()
        return "connected"
    except Exception:
        return "unavailable"


def cache_get_json(key: str) -> Any | None:
    client = get_redis_client()
    if client is None:
        return None
    try:
        raw = client.get(key)
        if raw is None:
            return None
        return json.loads(raw)
    except Exception:
        return None


def cache_set_json(key: str, value: Any, ttl_seconds: int = 120) -> None:
    client = get_redis_client()
    if client is None:
        return
    try:
        client.set(key, json.dumps(value), ex=ttl_seconds)
    except Exception:
        pass


def cache_delete(*keys: str) -> None:
    client = get_redis_client()
    if client is None or not keys:
        return
    try:
        client.delete(*keys)
    except Exception:
        pass


def invalidate_user_cache(user_id: int, subject_slug: str | None = None) -> None:
    keys = [
        f"home:{user_id}",
        f"subjects:{user_id}",
        f"maps:list:{user_id}",
    ]
    if subject_slug:
        keys.append(f"subject:{user_id}:{subject_slug}")
    else:
        for slug in ("history", "geography", "civics", "economics"):
            keys.append(f"subject:{user_id}:{slug}")
    cache_delete(*keys)


def invalidate_map_cache(user_id: int, map_id: str) -> None:
    cache_delete(
        f"home:{user_id}",
        f"maps:list:{user_id}",
        f"map:detail:{user_id}:{map_id}",
    )
