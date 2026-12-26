from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.chapters import ChapterNotFoundError, list_chapters, load_chapter
from app.config import Settings
from app.db import Database
from app.pdf_reader import BookNotFoundError, list_books, read_book_pages, search_book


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
        try:
            yield
        finally:
            await db.close()

    app = FastAPI(
        title="10th Social Science API",
        version="0.1.0",
        description="Chapter content and progress sync API for the Class 10 Social Science learning website.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "PUT"],
        allow_headers=["*"],
    )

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

    @app.get("/health")
    async def health() -> dict[str, str]:
        db_status = await db.ping()
        return {"status": "ok", "database": db_status}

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
        if await db.ping() != "connected":
            raise HTTPException(status_code=503, detail="Database is not connected.")
        record = await db.get_progress(device_id)
        if record is None:
            raise HTTPException(status_code=404, detail="Progress not found.")
        return record

    @app.put("/progress/{device_id}")
    async def put_progress(device_id: str, payload: ProgressPayload) -> dict[str, Any]:
        if await db.ping() != "connected":
            raise HTTPException(status_code=503, detail="Database is not connected.")
        record = await db.upsert_progress(device_id, payload.nickname, payload.progress)
        if record is None:
            raise HTTPException(status_code=500, detail="Failed to save progress.")
        return record

    return app


app = create_app()
