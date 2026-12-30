from datetime import datetime, timedelta, timezone
import socket
from fastapi import Depends, HTTPException, Request, status
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
import jwt
import requests
from sqlalchemy import select
from sqlalchemy.orm import Session
import urllib3.util.connection as urllib3_conn

from app.cache import _CACHE_MISS, cache_get_json, cache_set_json, l1_get, l1_set
from app.config import get_settings
from app.database import get_db
from app.models.user import User


# Force IPv4 when host IPv6 DNS hangs so Google public-cert fetches don't stall
urllib3_conn.allowed_gai_family = lambda: socket.AF_INET
_google_session = requests.Session()
_google_request = google_requests.Request(session=_google_session)

_AUTH_CACHE_TTL_SECONDS = 15


def verify_firebase_google_token(token: str) -> dict:
    """Verify a Firebase ID token issued after Google sign-in."""
    settings = get_settings()
    try:
        claims = google_id_token.verify_firebase_token(
            token,
            _google_request,
            audience=settings.firebase_project_id,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Google sign-in token",
        ) from exc

    if not claims or not claims.get("sub") or not claims.get("email"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google account email is required",
        )
    if claims.get("email_verified") is not True:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Verified email address is required",
        )
    firebase_meta = claims.get("firebase") or {}
    if firebase_meta.get("sign_in_provider") != "google.com":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Only Google sign-in is allowed",
        )
    return claims


def create_session_token(user: User) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "role": user.role,
        "sv": user.session_version,
        "iat": now,
        "exp": now + timedelta(days=settings.jwt_expire_days),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def decode_session_token(token: str) -> dict:
    settings = get_settings()
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session",
        ) from exc


def _snapshot_from_user(user: User) -> dict:
    return {
        "id": user.id,
        "firebase_uid": user.firebase_uid,
        "email": user.email,
        "name": user.name,
        "school": user.school,
        "role": user.role,
        "is_blocked": bool(user.is_blocked),
        "onboarding_completed": bool(user.onboarding_completed),
        "session_version": int(user.session_version or 1),
        "points": int(user.points or 0),
        "global_map_state": user.global_map_state or "{}",
        "created_at": user.created_at.isoformat() if user.created_at else datetime.now(timezone.utc).isoformat(),
        "updated_at": user.updated_at.isoformat() if user.updated_at else datetime.now(timezone.utc).isoformat(),
    }


def _user_from_snapshot(snap: dict) -> User:
    return User(
        id=int(snap["id"]),
        firebase_uid=str(snap["firebase_uid"]),
        email=str(snap["email"]),
        name=str(snap["name"]),
        school=snap.get("school"),
        role=str(snap.get("role", "student")),
        is_blocked=bool(snap.get("is_blocked", False)),
        onboarding_completed=bool(snap.get("onboarding_completed", False)),
        session_version=int(snap.get("session_version", 1)),
        points=int(snap.get("points", 0)),
        global_map_state=str(snap.get("global_map_state") or "{}"),
        created_at=datetime.fromisoformat(snap["created_at"]),
        updated_at=datetime.fromisoformat(snap["updated_at"]),
    )


def _load_user_cached(db: Session, user_id: int, token_sv: int) -> User | None:
    l1_key = f"l1:auth:user:{user_id}"
    cached_l1 = l1_get(l1_key)
    if cached_l1 is not _CACHE_MISS and isinstance(cached_l1, dict):
        if int(cached_l1.get("session_version", 1)) >= token_sv:
            return _user_from_snapshot(cached_l1)

    redis_key = f"auth:user:{user_id}"
    cached_redis = cache_get_json(redis_key)
    if isinstance(cached_redis, dict) and int(cached_redis.get("session_version", 1)) >= token_sv:
        l1_set(l1_key, cached_redis, ttl_seconds=_AUTH_CACHE_TTL_SECONDS)
        return _user_from_snapshot(cached_redis)

    user = db.scalar(select(User).where(User.id == user_id))
    if user is None:
        return None
    snap = _snapshot_from_user(user)
    l1_set(l1_key, snap, ttl_seconds=_AUTH_CACHE_TTL_SECONDS)
    cache_set_json(redis_key, snap, ttl_seconds=_AUTH_CACHE_TTL_SECONDS)
    return user


def get_optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    settings = get_settings()
    token = request.cookies.get(settings.cookie_name)
    if not token:
        return None
    try:
        payload = decode_session_token(token)
        user_id = int(payload["sub"])
        token_sv = int(payload["sv"])
    except (HTTPException, KeyError, ValueError, TypeError):
        return None

    user = _load_user_cached(db, user_id, token_sv)
    if user is None or user.is_blocked or user.session_version != token_sv:
        return None
    return user


def _resolve_auth_token(request: Request) -> tuple[int, int]:
    settings = get_settings()
    token = request.cookies.get(settings.cookie_name)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    payload = decode_session_token(token)
    try:
        user_id = int(payload["sub"])
        token_sv = int(payload["sv"])
    except (KeyError, ValueError, TypeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid session",
        ) from exc
    return user_id, token_sv


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    user_id, token_sv = _resolve_auth_token(request)
    user = _load_user_cached(db, user_id, token_sv)
    if user is None or user.session_version != token_sv:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or signed out",
        )
    if user.is_blocked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is blocked",
        )
    return user


def get_current_mutable_user(request: Request, db: Session = Depends(get_db)) -> User:
    """Load a fresh, session-attached User row for endpoints that persist user updates."""
    user_id, token_sv = _resolve_auth_token(request)
    user = db.scalar(select(User).where(User.id == user_id))
    if user is None or user.session_version != token_sv:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or signed out",
        )
    if user.is_blocked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is blocked",
        )
    return user


def is_admin_user(user: User | None) -> bool:
    if user is None or user.is_blocked:
        return False
    settings = get_settings()
    admin_email = settings.admin_email.strip().lower()
    if admin_email:
        return user.role == "admin" and user.email.lower() == admin_email
    return user.role == "admin"


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if not is_admin_user(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )
    return current_user
