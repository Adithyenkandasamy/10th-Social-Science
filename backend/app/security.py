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

from app.config import get_settings
from app.database import get_db
from app.models.user import User


# Force IPv4 when host IPv6 DNS hangs so Google public-cert fetches don't stall
urllib3_conn.allowed_gai_family = lambda: socket.AF_INET
_google_session = requests.Session()
_google_request = google_requests.Request(session=_google_session)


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

    user = db.scalar(select(User).where(User.id == user_id))
    if user is None or user.is_blocked or user.session_version != token_sv:
        return None
    return user


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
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
