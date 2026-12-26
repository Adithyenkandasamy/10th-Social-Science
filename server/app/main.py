from __future__ import annotations

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.config import Settings
from app.content_loader import ChapterNotFoundError, ItemNotFoundError, load_chapter_item
from app.explainer import ExplainService
from app.rate_limit import SlidingWindowRateLimiter


class ExplainRequest(BaseModel):
    chapterId: str = Field(..., min_length=1, max_length=64)
    itemId: str = Field(..., min_length=1, max_length=64)


class ExplainResponse(BaseModel):
    chapterId: str
    itemId: str
    explanation: str
    cached: bool
    fallback: bool


def create_app(settings: Settings | None = None, explain_service: ExplainService | None = None) -> FastAPI:
    """Create and configure the FastAPI application."""
    cfg = settings or Settings()
    service = explain_service or ExplainService(cfg)
    limiter = SlidingWindowRateLimiter(
        max_requests=cfg.rate_limit_requests,
        window_seconds=cfg.rate_limit_window_seconds,
    )

    app = FastAPI(
        title="10th Social Science AI Service",
        version="0.1.0",
        description="Textbook-grounded simple explanation service for Class 10 Social Science.",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/explain", response_model=ExplainResponse)
    async def explain(
        payload: ExplainRequest,
        request: Request,
        x_device_id: str | None = Header(default=None),
    ) -> ExplainResponse:
        device_key = (x_device_id or "").strip() or (request.client.host if request.client else "anonymous")
        if not limiter.allow(device_key):
            raise HTTPException(status_code=429, detail="Too many requests. Please wait a moment and try again.")

        try:
            item = load_chapter_item(cfg.resolved_content_dir, payload.chapterId, payload.itemId)
        except ChapterNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ItemNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

        result = await service.explain(item)
        return ExplainResponse(
            chapterId=item.chapter_id,
            itemId=item.item_id,
            explanation=result.explanation,
            cached=result.cached,
            fallback=result.fallback,
        )

    return app


app = create_app()
