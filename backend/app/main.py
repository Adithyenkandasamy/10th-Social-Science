from contextlib import asynccontextmanager
import logging
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import SessionLocal, get_db
from app.routers.auth import router as auth_router
from app.routers.curriculum import router as curriculum_router
from app.seed import seed_syllabus


logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
            seed_syllabus(db)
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

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth_router)
    app.include_router(curriculum_router)
    # Also support /api prefix in case NEXT_PUBLIC_API_URL includes /api
    app.include_router(auth_router, prefix="/api", include_in_schema=False)
    app.include_router(curriculum_router, prefix="/api", include_in_schema=False)

    @app.get("/health")
    @app.get("/api/health", include_in_schema=False)
    def health(db: Session = Depends(get_db)) -> dict[str, str]:
        try:
            db.execute(text("SELECT 1"))
        except SQLAlchemyError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database connection failed",
            ) from exc
        return {"status": "ok", "database": "connected"}

    return app


app = create_app()
