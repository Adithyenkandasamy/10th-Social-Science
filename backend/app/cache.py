from collections.abc import Callable
import json
import logging
import threading
import time
from typing import Any

import redis

from app.config import get_settings

logger = logging.getLogger(__name__)

_CIRCUIT_COOLDOWN_SECONDS = 60.0
_REDIS_TIMEOUT_SECONDS = 1.5
_L1_MAX_ENTRIES = 4096

_CACHE_MISS = object()

_client_lock = threading.Lock()
_client: Any = None
_client_initialized = False
_circuit_open_until = 0.0
_probe_in_flight = False

_l1_lock = threading.Lock()
_l1_store: dict[str, tuple[float, Any]] = {}
_reset_hooks: list[Callable[[], None]] = []


def register_cache_reset_hook(hook: Callable[[], None]) -> None:
    if hook not in _reset_hooks:
        _reset_hooks.append(hook)


def l1_get(key: str) -> Any:
    now = time.monotonic()
    with _l1_lock:
        entry = _l1_store.get(key)
        if entry is None:
            return _CACHE_MISS
        expires_at, value = entry
        if expires_at <= now:
            _l1_store.pop(key, None)
            return _CACHE_MISS
        return value


def l1_set(key: str, value: Any, ttl_seconds: float = 300.0) -> None:
    expires_at = time.monotonic() + max(0.1, ttl_seconds)
    with _l1_lock:
        if len(_l1_store) >= _L1_MAX_ENTRIES and key not in _l1_store:
            now = time.monotonic()
            expired = [k for k, (exp, _) in _l1_store.items() if exp <= now]
            for k in expired:
                _l1_store.pop(k, None)
            if len(_l1_store) >= _L1_MAX_ENTRIES:
                oldest_key = next(iter(_l1_store), None)
                if oldest_key is not None:
                    _l1_store.pop(oldest_key, None)
        _l1_store[key] = (expires_at, value)


def l1_delete(*keys: str) -> None:
    if not keys:
        return
    with _l1_lock:
        for key in keys:
            _l1_store.pop(key, None)


def l1_clear() -> None:
    with _l1_lock:
        _l1_store.clear()
    for hook in list(_reset_hooks):
        try:
            hook()
        except Exception:
            pass


def get_redis_client() -> Any | None:
    global _client, _client_initialized
    with _client_lock:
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
                socket_connect_timeout=_REDIS_TIMEOUT_SECONDS,
                socket_timeout=_REDIS_TIMEOUT_SECONDS,
                retry_on_timeout=False,
            )
            _client = client
        except Exception as exc:
            logger.warning("Redis client initialization failed; running without cache: %s", exc)
            _client = None
        return _client


def _enter_redis_call() -> tuple[Any | None, bool]:
    client = get_redis_client()
    if client is None:
        return None, False
    now = time.monotonic()
    with _client_lock:
        global _probe_in_flight
        if _circuit_open_until > 0.0:
            if now < _circuit_open_until:
                return None, False
            if _probe_in_flight:
                return None, False
            _probe_in_flight = True
            return client, True
        return client, False


def _record_redis_success(is_probe: bool) -> None:
    global _circuit_open_until, _probe_in_flight
    with _client_lock:
        if is_probe or _circuit_open_until > 0.0:
            _circuit_open_until = 0.0
            _probe_in_flight = False


def _record_redis_failure(exc: Exception, is_probe: bool) -> None:
    global _circuit_open_until, _probe_in_flight
    with _client_lock:
        was_closed = _circuit_open_until == 0.0
        _circuit_open_until = time.monotonic() + _CIRCUIT_COOLDOWN_SECONDS
        _probe_in_flight = False
    if was_closed or is_probe:
        logger.warning(
            "Redis unavailable; disabling Redis calls for %.0fs: %s",
            _CIRCUIT_COOLDOWN_SECONDS,
            exc,
        )


def set_cache_client_for_tests(client: Any | None) -> None:
    global _client, _client_initialized, _circuit_open_until, _probe_in_flight
    with _client_lock:
        _client = client
        _client_initialized = True
        _circuit_open_until = 0.0
        _probe_in_flight = False
    l1_clear()


def reset_cache_client() -> None:
    global _client, _client_initialized, _circuit_open_until, _probe_in_flight
    with _client_lock:
        _client = None
        _client_initialized = False
        _circuit_open_until = 0.0
        _probe_in_flight = False
    l1_clear()


def redis_status() -> str:
    url = (get_settings().redis_url or "").strip()
    if not url and not _client_initialized:
        return "disabled"
    client, is_probe = _enter_redis_call()
    if client is None:
        return "disabled" if get_redis_client() is None else "unavailable"
    try:
        client.ping()
        _record_redis_success(is_probe)
        return "connected"
    except Exception as exc:
        _record_redis_failure(exc, is_probe)
        return "unavailable"


def cache_get_json(key: str) -> Any | None:
    client, is_probe = _enter_redis_call()
    if client is None:
        return None
    try:
        raw = client.get(key)
        _record_redis_success(is_probe)
        if raw is None:
            return None
        return json.loads(raw)
    except (json.JSONDecodeError, TypeError, ValueError):
        return None
    except Exception as exc:
        _record_redis_failure(exc, is_probe)
        return None


def cache_set_json(key: str, value: Any, ttl_seconds: int = 120) -> None:
    client, is_probe = _enter_redis_call()
    if client is None:
        return
    try:
        client.set(key, json.dumps(value), ex=ttl_seconds)
        _record_redis_success(is_probe)
    except Exception as exc:
        _record_redis_failure(exc, is_probe)


def cache_delete(*keys: str) -> None:
    if not keys:
        return
    client, is_probe = _enter_redis_call()
    if client is None:
        return
    try:
        client.delete(*keys)
        _record_redis_success(is_probe)
    except Exception as exc:
        _record_redis_failure(exc, is_probe)


def invalidate_auth_cache(user_id: int) -> None:
    l1_delete(f"l1:auth:user:{user_id}")
    cache_delete(f"auth:user:{user_id}")


def invalidate_user_cache(user_id: int, subject_slug: str | None = None) -> None:
    keys = [
        f"home:{user_id}",
        f"subjects:{user_id}",
        f"maps:list:{user_id}",
        f"auth:user:{user_id}",
    ]
    if subject_slug:
        keys.append(f"subject:{user_id}:{subject_slug}")
    else:
        for slug in ("history", "geography", "civics", "economics"):
            keys.append(f"subject:{user_id}:{slug}")
    l1_delete(f"l1:auth:user:{user_id}")
    cache_delete(*keys)


def invalidate_map_cache(user_id: int, map_id: str) -> None:
    l1_delete(f"l1:auth:user:{user_id}")
    cache_delete(
        f"home:{user_id}",
        f"maps:list:{user_id}",
        f"map:detail:{user_id}:{map_id}",
        f"auth:user:{user_id}",
    )
