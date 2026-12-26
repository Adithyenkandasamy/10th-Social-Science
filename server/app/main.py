from __future__ import annotations

from contextlib import asynccontextmanager
import csv
from datetime import datetime, timezone
import io
import secrets
import string
from typing import Any, Literal
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from app.auth import create_access_token, decode_access_token, hash_password, verify_password
from app.chapters import ChapterNotFoundError, list_chapters, load_chapter, update_chapter_status
from app.config import Settings
from app.db import Database
from app.google_oauth import (
    build_google_authorize_url,
    create_oauth_state,
    exchange_code_for_google_identity,
    verify_firebase_id_token,
    verify_oauth_state,
)
from app.pdf_reader import BookNotFoundError, list_books, read_book_pages, search_book


class FirebaseLoginPayload(BaseModel):
    idToken: str = Field(..., min_length=20)


class StudentPinLoginPayload(BaseModel):
    loginCode: str = Field(..., min_length=3, max_length=24)
    pin: str = Field(..., min_length=4, max_length=12)


class AdminCreateStudentPayload(BaseModel):
    displayName: str = Field(..., min_length=1, max_length=64)
    schoolName: str = Field(default="Not added yet", max_length=120)
    parentConsent: bool = False
    loginCode: str | None = Field(default=None, max_length=24)
    pin: str | None = Field(default=None, min_length=4, max_length=12)


class AdminCsvStudentsPayload(BaseModel):
    csvText: str = Field(..., min_length=1, max_length=50_000)


class AdminResetPinPayload(BaseModel):
    pin: str | None = Field(default=None, min_length=4, max_length=12)


class AdminConsentPayload(BaseModel):
    parentConsent: bool


class OnboardingPayload(BaseModel):
    displayName: str = Field(..., min_length=1, max_length=64)
    schoolName: str = Field(default="Not added yet", min_length=1, max_length=120)


class RegisterPayload(BaseModel):
    username: str = Field(..., min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_.-]+$")
    displayName: str = Field(..., min_length=1, max_length=64)
    password: str = Field(..., min_length=4, max_length=128)


class LoginPayload(BaseModel):
    username: str = Field(..., min_length=1, max_length=32)
    password: str = Field(..., min_length=1, max_length=128)


class UserProgressPayload(BaseModel):
    streak: int = Field(default=0, ge=0)
    longestStreak: int = Field(default=0, ge=0)
    lastStudyDate: str = Field(default="", max_length=32)
    progress: dict[str, Any] = Field(default_factory=dict)


class AttemptPayload(BaseModel):
    subject: str = Field(default="social-science", max_length=64)
    chapterId: str = Field(..., min_length=1, max_length=64)
    activity: str = Field(..., min_length=1, max_length=32)
    questionId: str = Field(..., min_length=1, max_length=64)
    isCorrect: bool
    score: int = Field(default=0, ge=0)


class CreateClassPayload(BaseModel):
    name: str = Field(..., min_length=1, max_length=32)
    section: str = Field(default="", max_length=16)


class JoinClassPayload(BaseModel):
    joinCode: str = Field(..., min_length=4, max_length=16)


class CreateAssignmentPayload(BaseModel):
    classId: int
    subject: str = Field(default="social-science", max_length=64)
    chapterId: str = Field(..., min_length=1, max_length=64)
    activity: str = Field(default="all", max_length=32)
    dueDate: str = Field(default="", max_length=32)


class AdminUserUpdatePayload(BaseModel):
    isActive: bool | None = None
    role: Literal["student", "teacher", "admin"] | None = None


class ChapterStatusPayload(BaseModel):
    status: Literal["draft", "in_review", "approved", "published", "archived"]
    reviewed: bool | None = None


class ProgressPayload(BaseModel):
    nickname: str = Field(default="", max_length=64)
    progress: dict[str, Any] = Field(default_factory=dict)


def _compute_earned_badges(streak: int, longest_streak: int, progress: dict[str, Any]) -> list[str]:
    earned: list[str] = []
    chapters = list(progress.values()) if isinstance(progress, dict) else []
    total_notes = sum(len(ch.get("notesRead", [])) for ch in chapters if isinstance(ch, dict))
    total_cards = sum(len(ch.get("flashcardsDone", [])) for ch in chapters if isinstance(ch, dict))
    total_mcq = sum(len(ch.get("mcqCorrect", [])) for ch in chapters if isinstance(ch, dict))
    any_map = any(bool(ch.get("mapCompleted")) for ch in chapters if isinstance(ch, dict))
    any_timeline = any(bool(ch.get("timelineCompleted")) for ch in chapters if isinstance(ch, dict))

    if total_notes >= 1:
        earned.append("first-step")
    if total_cards >= 5:
        earned.append("flashcard-finisher")
    if total_mcq >= 5:
        earned.append("quiz-starter")
    if any_map:
        earned.append("map-explorer")
    if any_timeline:
        earned.append("timeline-pro")
    best_streak = max(streak, longest_streak)
    if best_streak >= 3:
        earned.append("consistent-learner")
    if best_streak >= 7:
        earned.append("7-day-learner")
    return earned


def _generate_login_code() -> str:
    alphabet = string.ascii_uppercase + string.digits
    return "TN" + "".join(secrets.choice(alphabet) for _ in range(5))


def _generate_pin() -> str:
    return "".join(secrets.choice(string.digits) for _ in range(4))


def _serialize_user(user: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": user["id"],
        "username": user["username"],
        "displayName": user["display_name"],
        "role": user["role"],
        "schoolName": user.get("school_name", ""),
        "standard": user.get("standard", "10"),
        "medium": user.get("medium", "en"),
        "onboardingCompleted": bool(user.get("onboarding_completed", False)),
        "loginCode": user.get("login_code"),
        "parentConsent": bool(user.get("parent_consent", False)),
    }


def create_app(
    settings: Settings | None = None,
    database: Database | None = None,
    google_http_client: httpx.AsyncClient | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application."""
    cfg = settings or Settings()
    if not cfg.jwt_secret.strip():
        raise RuntimeError("Missing required JWT_SECRET in server/.env")
    if not cfg.admin_password.strip():
        raise RuntimeError("Missing required ADMIN_PASSWORD in server/.env")
    db = database or Database(cfg.database_url)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        await db.connect()
        if await db.ping() == "connected" and cfg.admin_username and cfg.admin_password:
            await db.ensure_admin(cfg.admin_username, hash_password(cfg.admin_password))
        try:
            yield
        finally:
            await db.close()

    app = FastAPI(
        title="10th Social Science API",
        version="0.3.0",
        description="School pilot API for Class 10 Social Science: auth, content, progress, badges, teacher, and admin.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH"],
        allow_headers=["*"],
    )

    async def require_db() -> None:
        if await db.ping() != "connected":
            raise HTTPException(status_code=503, detail="Database is not connected.")

    async def get_current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
        await require_db()
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(status_code=401, detail="Not signed in.")
        token = authorization.split(" ", 1)[1].strip()
        try:
            payload = decode_access_token(token, cfg.jwt_secret)
            user_id = int(payload["sub"])
        except (jwt.PyJWTError, KeyError, ValueError) as exc:
            raise HTTPException(status_code=401, detail="Invalid or expired session.") from exc

        user = await db.get_user_by_id(user_id)
        if user is None or not user.get("is_active", True):
            raise HTTPException(status_code=401, detail="Account is inactive or not found.")
        return _serialize_user(user)

    async def require_teacher(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        if user["role"] not in {"teacher", "admin"}:
            raise HTTPException(status_code=403, detail="Teacher access required.")
        return user

    async def require_admin(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        if user["role"] != "admin":
            raise HTTPException(status_code=403, detail="Admin access required.")
        return user

    @app.get("/")
    async def root() -> dict[str, str]:
        return {
            "service": "10th Social Science API",
            "status": "ok",
            "health": "/health",
            "books": "/books",
            "chapters": "/chapters",
            "docs": "/docs",
        }

    @app.get("/health")
    async def health() -> dict[str, str]:
        db_status = await db.ping()
        return {"status": "ok", "database": db_status}

    @app.post("/auth/register")
    async def register(payload: RegisterPayload) -> dict[str, Any]:
        await require_db()
        existing = await db.get_user_by_username(payload.username)
        if existing is not None:
            raise HTTPException(status_code=409, detail="Username is already taken.")

        created = await db.create_user(
            username=payload.username,
            display_name=payload.displayName,
            password_hash=hash_password(payload.password),
            role="student",
        )
        if created is None:
            raise HTTPException(status_code=500, detail="Could not create account.")

        token = create_access_token(
            user_id=created["id"],
            username=created["username"],
            role=created["role"],
            secret=cfg.jwt_secret,
            expire_hours=cfg.jwt_expire_hours,
        )
        return {
            "token": token,
            "user": _serialize_user(created),
        }

    @app.post("/auth/login")
    async def login(payload: LoginPayload) -> dict[str, Any]:
        await require_db()
        user = await db.get_user_by_username(payload.username)
        if user is None or not verify_password(payload.password, user["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid username or password.")
        if not user.get("is_active", True):
            raise HTTPException(status_code=403, detail="Account is disabled.")

        token = create_access_token(
            user_id=user["id"],
            username=user["username"],
            role=user["role"],
            secret=cfg.jwt_secret,
            expire_hours=cfg.jwt_expire_hours,
        )
        return {
            "token": token,
            "user": _serialize_user(user),
        }

    @app.get("/auth/google/status")
    async def google_auth_status() -> dict[str, bool]:
        return {"configured": cfg.google_oauth_configured}

    @app.post("/auth/firebase")
    async def firebase_login(payload: FirebaseLoginPayload) -> dict[str, Any]:
        await require_db()
        if not cfg.firebase_project_id.strip():
            raise HTTPException(
                status_code=503,
                detail="FIREBASE_PROJECT_ID must be set in server/.env while Firebase login is in use.",
            )
        try:
            identity = verify_firebase_id_token(payload.idToken, cfg.firebase_project_id)
        except (jwt.PyJWTError, ValueError) as exc:
            raise HTTPException(status_code=401, detail="Invalid or expired Firebase sign-in token.") from exc

        user = await db.get_or_create_google_user(identity["sub"], identity["name"])
        if user is None or not user.get("is_active", True):
            raise HTTPException(status_code=403, detail="Account is inactive or unavailable.")

        token = create_access_token(
            user_id=user["id"],
            username=user["username"],
            role="student",
            secret=cfg.jwt_secret,
            expire_hours=cfg.jwt_expire_hours,
        )
        return {
            "token": token,
            "user": _serialize_user(user),
        }

    @app.post("/auth/student-login")
    async def student_pin_login(payload: StudentPinLoginPayload) -> dict[str, Any]:
        await require_db()
        user = await db.get_user_by_login_code(payload.loginCode)
        if user is None:
            raise HTTPException(status_code=401, detail="Invalid login code or PIN.")
        if not user.get("is_active", True):
            raise HTTPException(status_code=403, detail="Account is disabled.")

        locked_until = user.get("locked_until")
        if locked_until is not None:
            now = datetime.now(timezone.utc)
            if isinstance(locked_until, str):
                locked_dt = datetime.fromisoformat(locked_until)
            else:
                locked_dt = locked_until
            if locked_dt > now:
                raise HTTPException(
                    status_code=423,
                    detail="Account locked after 5 wrong PIN tries. Ask admin to reset your PIN or wait 15 minutes.",
                )

        if not user.get("pin_hash") or not verify_password(payload.pin, user["pin_hash"]):
            fail_info = await db.record_pin_failure(user["id"])
            attempts = fail_info.get("failed_pin_attempts", 1) if fail_info else 1
            if attempts >= 5:
                raise HTTPException(
                    status_code=423,
                    detail="Too many wrong PIN tries. Account locked for 15 minutes.",
                )
            raise HTTPException(
                status_code=401,
                detail=f"Wrong PIN. {5 - attempts} tries left.",
            )

        await db.clear_pin_failures(user["id"])
        token = create_access_token(
            user_id=user["id"],
            username=user["username"],
            role="student",
            secret=cfg.jwt_secret,
            expire_hours=cfg.jwt_expire_hours,
        )
        return {
            "token": token,
            "user": _serialize_user(user),
        }

    @app.get("/auth/google/login")
    async def google_login():
        await require_db()
        if not cfg.google_oauth_configured:
            raise HTTPException(
                status_code=503,
                detail="Google login is not configured yet on this server. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in server/.env.",
            )
        state = create_oauth_state(cfg.jwt_secret)
        url = build_google_authorize_url(cfg.google_client_id, cfg.google_redirect_uri, state)
        return RedirectResponse(url=url, status_code=302)

    @app.get("/auth/google/callback")
    async def google_callback(
        code: str | None = None,
        state: str | None = None,
        error: str | None = None,
    ):
        frontend_cb = f"{cfg.frontend_url.rstrip('/')}/auth/callback"
        if error:
            return RedirectResponse(url=f"{frontend_cb}?{urlencode({'error': 'Google sign-in was cancelled.'})}", status_code=302)
        if not code or not state or not verify_oauth_state(state, cfg.jwt_secret):
            return RedirectResponse(url=f"{frontend_cb}?{urlencode({'error': 'Invalid or expired Google sign-in session.'})}", status_code=302)
        if not cfg.google_oauth_configured:
            return RedirectResponse(url=f"{frontend_cb}?{urlencode({'error': 'Google sign-in is not configured on the server.'})}", status_code=302)

        await require_db()
        try:
            identity = await exchange_code_for_google_identity(
                code=code,
                client_id=cfg.google_client_id,
                client_secret=cfg.google_client_secret,
                redirect_uri=cfg.google_redirect_uri,
                http_client=google_http_client,
            )
        except (httpx.HTTPError, ValueError):
            return RedirectResponse(url=f"{frontend_cb}?{urlencode({'error': 'Could not verify your Google account. Please try again.'})}", status_code=302)

        user = await db.get_or_create_google_user(identity["sub"], identity["name"])
        if user is None or not user.get("is_active", True):
            return RedirectResponse(url=f"{frontend_cb}?{urlencode({'error': 'Account is inactive or unavailable.'})}", status_code=302)

        token = create_access_token(
            user_id=user["id"],
            username=user["username"],
            role="student",
            secret=cfg.jwt_secret,
            expire_hours=cfg.jwt_expire_hours,
        )
        return RedirectResponse(url=f"{frontend_cb}#token={token}", status_code=302)

    @app.get("/auth/me")
    async def auth_me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        return user

    @app.put("/me/onboarding")
    async def complete_onboarding(
        payload: OnboardingPayload,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        updated = await db.complete_student_onboarding(
            user_id=user["id"],
            display_name=payload.displayName,
            school_name=payload.schoolName,
        )
        if updated is None:
            raise HTTPException(status_code=500, detail="Could not save onboarding profile.")
        return _serialize_user(updated)

    @app.get("/me/progress")
    async def get_my_progress(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        record = await db.get_user_progress(user["id"])
        return record or {"streak": 0, "longestStreak": 0, "lastStudyDate": "", "progress": {}, "updatedAt": None}

    @app.put("/me/progress")
    async def put_my_progress(
        payload: UserProgressPayload,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        record = await db.upsert_user_progress(
            user_id=user["id"],
            streak=payload.streak,
            longest_streak=max(payload.longestStreak, payload.streak),
            last_study_date=payload.lastStudyDate,
            progress=payload.progress,
        )
        if record is None:
            raise HTTPException(status_code=500, detail="Failed to save progress.")
        earned = _compute_earned_badges(record["streak"], record["longestStreak"], record["progress"])
        await db.sync_badges_for_user(user["id"], earned)
        return record

    @app.post("/me/attempts")
    async def post_my_attempt(
        payload: AttemptPayload,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        record = await db.record_attempt(
            student_id=user["id"],
            subject=payload.subject,
            chapter_id=payload.chapterId,
            activity=payload.activity,
            question_id=payload.questionId,
            is_correct=payload.isCorrect,
            score=payload.score,
        )
        if record is None:
            raise HTTPException(status_code=500, detail="Failed to record attempt.")
        return record

    @app.get("/me/badges")
    async def get_my_badges(user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
        prog = await db.get_user_progress(user["id"]) or {"streak": 0, "longestStreak": 0, "progress": {}}
        earned = _compute_earned_badges(
            prog.get("streak", 0), prog.get("longestStreak", 0), prog.get("progress", {})
        )
        return await db.sync_badges_for_user(user["id"], earned)

    @app.post("/me/classes/join")
    async def join_class(
        payload: JoinClassPayload,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        joined = await db.join_class_by_code(user["id"], payload.joinCode)
        if joined is None:
            raise HTTPException(status_code=404, detail="Class join code not found.")
        return joined

    @app.get("/me/assignments")
    async def get_my_assignments(user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
        return await db.get_student_assignments(user["id"])

    # Teacher endpoints
    @app.post("/teacher/classes")
    async def teacher_create_class(
        payload: CreateClassPayload,
        user: dict[str, Any] = Depends(require_teacher),
    ) -> dict[str, Any]:
        created = await db.create_class(user["id"], payload.name, payload.section)
        if created is None:
            raise HTTPException(status_code=500, detail="Failed to create class.")
        await db.log_audit(user["id"], "create_class", "class", str(created["id"]), {"name": created["name"]})
        return created

    @app.get("/teacher/classes")
    async def teacher_list_classes(user: dict[str, Any] = Depends(require_teacher)) -> list[dict[str, Any]]:
        return await db.list_teacher_classes(user["id"])

    @app.post("/teacher/assignments")
    async def teacher_create_assignment(
        payload: CreateAssignmentPayload,
        user: dict[str, Any] = Depends(require_teacher),
    ) -> dict[str, Any]:
        overview = await db.get_teacher_class_overview(user["id"], payload.classId)
        if overview is None:
            raise HTTPException(status_code=404, detail="Class not found.")
        created = await db.create_assignment(
            class_id=payload.classId,
            teacher_id=user["id"],
            subject=payload.subject,
            chapter_id=payload.chapterId,
            activity=payload.activity,
            due_date=payload.dueDate,
        )
        if created is None:
            raise HTTPException(status_code=500, detail="Failed to create assignment.")
        return created

    @app.get("/teacher/classes/{class_id}/overview")
    async def teacher_class_overview(
        class_id: int,
        user: dict[str, Any] = Depends(require_teacher),
    ) -> dict[str, Any]:
        overview = await db.get_teacher_class_overview(user["id"], class_id)
        if overview is None:
            raise HTTPException(status_code=404, detail="Class not found.")
        return overview

    # Admin endpoints
    @app.get("/admin/students")
    async def admin_students(_: dict[str, Any] = Depends(require_admin)) -> list[dict[str, Any]]:
        return await db.list_student_streaks()

    @app.get("/admin/users")
    async def admin_users(_: dict[str, Any] = Depends(require_admin)) -> list[dict[str, Any]]:
        return await db.admin_list_users()

    @app.patch("/admin/users/{user_id}")
    async def admin_update_user(
        user_id: int,
        payload: AdminUserUpdatePayload,
        admin: dict[str, Any] = Depends(require_admin),
    ) -> dict[str, Any]:
        updated = await db.admin_update_user(user_id, payload.isActive, payload.role)
        if updated is None:
            raise HTTPException(status_code=404, detail="User not found.")
        await db.log_audit(
            admin["id"],
            "update_user",
            "user",
            str(user_id),
            {"isActive": payload.isActive, "role": payload.role},
        )
        return updated

    @app.get("/admin/classes")
    async def admin_classes(_: dict[str, Any] = Depends(require_admin)) -> list[dict[str, Any]]:
        return await db.admin_list_classes()

    @app.patch("/admin/chapters/{chapter_id}/status")
    async def admin_chapter_status(
        chapter_id: str,
        payload: ChapterStatusPayload,
        admin: dict[str, Any] = Depends(require_admin),
    ) -> dict[str, Any]:
        try:
            updated = update_chapter_status(
                cfg.resolved_content_dir, chapter_id, payload.status, payload.reviewed
            )
        except ChapterNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        await db.log_audit(
            admin["id"],
            "update_chapter_status",
            "chapter",
            chapter_id,
            {"status": updated["status"], "reviewed": updated["reviewed"]},
        )
        return updated

    @app.get("/admin/chapters")
    async def admin_list_chapters(_: dict[str, Any] = Depends(require_admin)) -> list[dict[str, Any]]:
        return list_chapters(cfg.resolved_content_dir, include_unpublished=True)

    @app.get("/admin/chapters/{chapter_id}")
    async def admin_preview_chapter(
        chapter_id: str,
        _: dict[str, Any] = Depends(require_admin),
    ) -> dict[str, Any]:
        try:
            return load_chapter(cfg.resolved_content_dir, chapter_id, include_unpublished=True)
        except ChapterNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @app.post("/admin/students")
    async def admin_create_student(
        payload: AdminCreateStudentPayload,
        admin: dict[str, Any] = Depends(require_admin),
    ) -> dict[str, Any]:
        await require_db()
        code = (payload.loginCode or _generate_login_code()).strip().upper()
        pin = (payload.pin or _generate_pin()).strip()
        existing = await db.get_user_by_login_code(code)
        if existing is not None:
            raise HTTPException(status_code=409, detail="Login code already exists.")

        created = await db.create_student_with_pin(
            login_code=code,
            display_name=payload.displayName,
            school_name=payload.schoolName,
            pin_hash=hash_password(pin),
            parent_consent=payload.parentConsent,
        )
        if created is None:
            raise HTTPException(status_code=500, detail="Could not create student.")
        await db.log_audit(admin["id"], "create_student", "user", str(created["id"]), {"loginCode": code})
        return {"student": _serialize_user(created), "loginCode": code, "pin": pin}

    @app.post("/admin/students/csv")
    async def admin_create_students_csv(
        payload: AdminCsvStudentsPayload,
        admin: dict[str, Any] = Depends(require_admin),
    ) -> dict[str, Any]:
        await require_db()
        reader = csv.reader(io.StringIO(payload.csvText.strip()))
        created_rows: list[dict[str, Any]] = []
        for row in reader:
            if not row or not row[0].strip():
                continue
            name = row[0].strip()
            if name.lower() in {"name", "displayname", "display_name", "student"}:
                continue
            school = row[1].strip() if len(row) > 1 and row[1].strip() else "Not added yet"
            consent_raw = row[2].strip().lower() if len(row) > 2 else "false"
            consent = consent_raw in {"true", "yes", "1", "y"}
            code = _generate_login_code()
            pin = _generate_pin()
            stu = await db.create_student_with_pin(
                login_code=code,
                display_name=name,
                school_name=school,
                pin_hash=hash_password(pin),
                parent_consent=consent,
            )
            if stu is not None:
                created_rows.append({"id": stu["id"], "displayName": name, "loginCode": code, "pin": pin})
        await db.log_audit(admin["id"], "bulk_create_students", "user", "csv", {"count": len(created_rows)})
        return {"created": created_rows}

    @app.post("/admin/students/{user_id}/reset-pin")
    async def admin_reset_pin(
        user_id: int,
        payload: AdminResetPinPayload,
        admin: dict[str, Any] = Depends(require_admin),
    ) -> dict[str, Any]:
        await require_db()
        new_pin = (payload.pin or _generate_pin()).strip()
        updated = await db.reset_student_pin(user_id, hash_password(new_pin))
        if updated is None:
            raise HTTPException(status_code=404, detail="Student not found.")
        await db.log_audit(admin["id"], "reset_student_pin", "user", str(user_id))
        return {"student": updated, "pin": new_pin}

    @app.patch("/admin/students/{user_id}/consent")
    async def admin_update_consent(
        user_id: int,
        payload: AdminConsentPayload,
        admin: dict[str, Any] = Depends(require_admin),
    ) -> dict[str, Any]:
        await require_db()
        updated = await db.update_parent_consent(user_id, payload.parentConsent)
        if updated is None:
            raise HTTPException(status_code=404, detail="Student not found.")
        await db.log_audit(
            admin["id"], "update_parent_consent", "user", str(user_id), {"parentConsent": payload.parentConsent}
        )
        return updated

    @app.get("/admin/audit-logs")
    async def admin_audit_logs(_: dict[str, Any] = Depends(require_admin)) -> list[dict[str, Any]]:
        return await db.admin_list_audit_logs()

    # Content & PDF endpoints
    @app.get("/books")
    async def get_books() -> list[dict[str, Any]]:
        return list_books(cfg.resolved_books_dir)

    @app.get("/books/{book_id}/pages")
    async def get_book_pages(book_id: str, start: int = 1, end: int = 5) -> dict[str, Any]:
        try:
            return read_book_pages(cfg.resolved_books_dir, book_id, start=start, end=end)
        except BookNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/books/{book_id}/search")
    async def search_book_text(book_id: str, q: str, limit: int = 10) -> dict[str, Any]:
        try:
            return search_book(cfg.resolved_books_dir, book_id, query=q, limit=min(max(limit, 1), 25))
        except BookNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @app.get("/chapters")
    async def get_chapters() -> list[dict[str, Any]]:
        return list_chapters(cfg.resolved_content_dir, include_unpublished=False)

    @app.get("/chapters/{chapter_id}")
    async def get_chapter(chapter_id: str) -> dict[str, Any]:
        try:
            return load_chapter(cfg.resolved_content_dir, chapter_id, include_unpublished=False)
        except ChapterNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @app.get("/progress/{device_id}")
    async def get_progress(device_id: str) -> dict[str, Any]:
        await require_db()
        record = await db.get_progress(device_id)
        if record is None:
            raise HTTPException(status_code=404, detail="Progress not found.")
        return record

    @app.put("/progress/{device_id}")
    async def put_progress(device_id: str, payload: ProgressPayload) -> dict[str, Any]:
        await require_db()
        record = await db.upsert_progress(device_id, payload.nickname, payload.progress)
        if record is None:
            raise HTTPException(status_code=500, detail="Failed to save progress.")
        return record

    return app


app = create_app()
