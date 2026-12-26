from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.config import Settings
from app.db import Database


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
        description="Progress sync API for the Class 10 Social Science learning website.",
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
            "docs": "/docs",
        }

    @app.get("/health")
    async def health() -> dict[str, str]:
        db_status = await db.ping()
        return {"status": "ok", "database": db_status}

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
