from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any

import jwt
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.auth import create_access_token, decode_access_token, hash_password, verify_password
from app.chapters import ChapterNotFoundError, list_chapters, load_chapter
from app.config import Settings
from app.db import Database
from app.pdf_reader import BookNotFoundError, list_books, read_book_pages, search_book


class RegisterPayload(BaseModel):
    username: str = Field(..., min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_.-]+$")
    displayName: str = Field(..., min_length=1, max_length=64)
    password: str = Field(..., min_length=4, max_length=128)


class LoginPayload(BaseModel):
    username: str = Field(..., min_length=1, max_length=32)
    password: str = Field(..., min_length=1, max_length=128)


class UserProgressPayload(BaseModel):
    streak: int = Field(default=0, ge=0)
    lastStudyDate: str = Field(default="", max_length=32)
    progress: dict[str, Any] = Field(default_factory=dict)


class ProgressPayload(BaseModel):
    nickname: str = Field(default="", max_length=64)
    progress: dict[str, Any] = Field(default_factory=dict)


def create_app(
    settings: Settings | None = None,
    database: Database | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application."""
    cfg = settings or Settings()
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
        version="0.2.0",
        description="Textbook content, student/admin auth, and streak tracking API.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT"],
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
        if user is None:
            raise HTTPException(status_code=401, detail="User no longer exists.")
        return {
            "id": user["id"],
            "username": user["username"],
            "displayName": user["display_name"],
            "role": user["role"],
        }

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
            "user": {
                "id": created["id"],
                "username": created["username"],
                "displayName": created["display_name"],
                "role": created["role"],
            },
        }

    @app.post("/auth/login")
    async def login(payload: LoginPayload) -> dict[str, Any]:
        await require_db()
        user = await db.get_user_by_username(payload.username)
        if user is None or not verify_password(payload.password, user["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid username or password.")

        token = create_access_token(
            user_id=user["id"],
            username=user["username"],
            role=user["role"],
            secret=cfg.jwt_secret,
            expire_hours=cfg.jwt_expire_hours,
        )
        return {
            "token": token,
            "user": {
                "id": user["id"],
                "username": user["username"],
                "displayName": user["display_name"],
                "role": user["role"],
            },
        }

    @app.get("/auth/me")
    async def auth_me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        return user

    @app.get("/me/progress")
    async def get_my_progress(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        record = await db.get_user_progress(user["id"])
        return record or {"streak": 0, "lastStudyDate": "", "progress": {}, "updatedAt": None}

    @app.put("/me/progress")
    async def put_my_progress(
        payload: UserProgressPayload,
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        record = await db.upsert_user_progress(
            user_id=user["id"],
            streak=payload.streak,
            last_study_date=payload.lastStudyDate,
            progress=payload.progress,
        )
        if record is None:
            raise HTTPException(status_code=500, detail="Failed to save progress.")
        return record

    @app.get("/admin/students")
    async def admin_students(_: dict[str, Any] = Depends(require_admin)) -> list[dict[str, Any]]:
        return await db.list_student_streaks()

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
        return list_chapters(cfg.resolved_content_dir)

    @app.get("/chapters/{chapter_id}")
    async def get_chapter(chapter_id: str) -> dict[str, Any]:
        try:
            return load_chapter(cfg.resolved_content_dir, chapter_id)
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
