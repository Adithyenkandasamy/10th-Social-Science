from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.cache import invalidate_auth_cache, invalidate_user_cache
from app.config import get_settings
from app.database import get_db
from app.models.user import User
from app.schemas.auth import AuthResponse, GoogleLoginRequest, ProfileUpdateRequest, UserOut
from app.security import (
    create_session_token,
    decode_session_token,
    get_current_mutable_user,
    get_current_user,
    verify_firebase_google_token,
)


router = APIRouter(prefix="/auth", tags=["auth"])


def _set_session_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.cookie_name,
        value=token,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        max_age=settings.jwt_expire_days * 24 * 60 * 60,
        path="/",
    )


@router.post("/google", response_model=AuthResponse)
def google_login(
    body: GoogleLoginRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    claims = verify_firebase_google_token(body.id_token)
    settings = get_settings()

    firebase_uid = str(claims["sub"])
    email = str(claims["email"]).strip().lower()
    display_name = str(claims.get("name") or email.split("@")[0]).strip()
    is_admin = bool(settings.admin_email and email == settings.admin_email.strip().lower())

    user = db.scalar(select(User).where(User.firebase_uid == firebase_uid))
    if user is None:
        user = db.scalar(select(User).where(User.email == email))

    if user is None:
        user = User(
            firebase_uid=firebase_uid,
            email=email,
            name=display_name,
            school="Admin" if is_admin else None,
            role="admin" if is_admin else "student",
            onboarding_completed=is_admin,
        )
        db.add(user)
    else:
        if user.is_blocked:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is blocked",
            )
        user.firebase_uid = firebase_uid
        user.email = email
        if is_admin:
            user.role = "admin"
            user.onboarding_completed = True

    db.commit()
    db.refresh(user)
    invalidate_auth_cache(user.id)

    token = create_session_token(user)
    _set_session_cookie(response, token)
    return AuthResponse(user=UserOut.model_validate(user))


@router.get("/me", response_model=AuthResponse)
def get_me(response: Response, current_user: User = Depends(get_current_user)) -> AuthResponse:
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return AuthResponse(user=UserOut.model_validate(current_user))


@router.post("/onboarding", response_model=AuthResponse)
@router.patch("/profile", response_model=AuthResponse)
def update_profile(
    body: ProfileUpdateRequest,
    current_user: User = Depends(get_current_mutable_user),
    db: Session = Depends(get_db),
) -> AuthResponse:
    current_user.name = body.name
    current_user.school = body.school
    current_user.onboarding_completed = True
    db.commit()
    db.refresh(current_user)
    invalidate_user_cache(current_user.id)
    return AuthResponse(user=UserOut.model_validate(current_user))


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    settings = get_settings()
    token = request.cookies.get(settings.cookie_name)
    if token:
        try:
            payload = decode_session_token(token)
            user_id = int(payload["sub"])
            user = db.scalar(select(User).where(User.id == user_id))
            if user is not None:
                user.session_version = (user.session_version or 1) + 1
                db.commit()
                invalidate_auth_cache(user.id)
        except (HTTPException, KeyError, ValueError, TypeError):
            pass

    for cookie_path in ("/", "/backend"):
        response.delete_cookie(
            key=settings.cookie_name,
            httponly=True,
            samesite="lax",
            secure=settings.cookie_secure,
            path=cookie_path,
        )
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return {"ok": True}
