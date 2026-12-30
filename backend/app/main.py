from contextlib import asynccontextmanager
import logging
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import inspect, text
from sqlalchemy.exc import ProgrammingError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.cache import redis_status
from app.config import get_settings
from app.database import SessionLocal, get_db
from app.routers.admin import router as admin_router
from app.routers.auth import router as auth_router
from app.routers.curriculum import router as curriculum_router
from app.routers.maps import router as maps_router
from app.routers.tracking import router as tracking_router
from app.routers.tts import router as tts_router
from app.seed import seed_syllabus


logger = logging.getLogger(__name__)
REQUIRED_TABLES = {"users", "subjects", "lessons", "lesson_progress", "activity_log", "daily_summary"}


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
            existing_tables = set(inspect(db.bind).get_table_names())
            if REQUIRED_TABLES.issubset(existing_tables):
                seed_syllabus(db)
            else:
                logger.warning(
                    "Database schema is missing Step 1 tables (%s). Run Alembic migrations.",
                    sorted(REQUIRED_TABLES - existing_tables),
                )
    except SQLAlchemyError as exc:
        logger.warning("Database not ready on startup (run migrations once PostgreSQL is up): %s", exc)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="10th Social Science Study API",
        version="0.1.0",
        lifespan=lifespan,
    )

    @app.exception_handler(ProgrammingError)
    async def handle_programming_error(_: Request, exc: ProgrammingError):
        logger.exception("Database schema mismatch: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "detail": "Database tables are not migrated yet. Reset or point DATABASE_URL to a clean database and run: uv run alembic upgrade head"
            },
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_: Request, exc: Exception):
        logger.exception("Unhandled server error: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "Internal server error"},
        )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(admin_router)
    app.include_router(auth_router)
    app.include_router(curriculum_router)
    app.include_router(maps_router)
    app.include_router(tracking_router)
    app.include_router(tts_router)
    # Also support /api prefix in case NEXT_PUBLIC_API_URL includes /api
    app.include_router(admin_router, prefix="/api", include_in_schema=False)
    app.include_router(auth_router, prefix="/api", include_in_schema=False)
    app.include_router(curriculum_router, prefix="/api", include_in_schema=False)
    app.include_router(maps_router, prefix="/api", include_in_schema=False)
    app.include_router(tracking_router, prefix="/api", include_in_schema=False)
    app.include_router(tts_router, prefix="/api", include_in_schema=False)

    @app.get("/health")
    @app.get("/api/health", include_in_schema=False)
    def health(db: Session = Depends(get_db)) -> dict[str, str]:
        try:
            db.execute(text("SELECT 1"))
            existing_tables = set(inspect(db.bind).get_table_names())
        except SQLAlchemyError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database connection failed",
            ) from exc
        if not REQUIRED_TABLES.issubset(existing_tables):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database tables missing; run: uv run alembic upgrade head",
            )
        return {"status": "ok", "database": "connected", "redis": redis_status()}

    return app


app = create_app()
