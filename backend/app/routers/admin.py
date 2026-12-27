import json
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models.curriculum import Lesson, Subject
from app.routers.curriculum import ALLOWED_SUBJECTS, _lesson_json_path, _read_lesson_json
from app.schemas.admin import (
    AdminLessonListItem,
    AdminLessonUpdateRequest,
    AdminVerifyRequest,
)
from app.security import require_admin


router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
)

CONTENT_GROUPS = (
    "sections",
    "words",
    "people",
    "timeline",
    "mcq",
    "fill",
    "statements",
    "match",
    "written",
)


def _count_flags(data: dict) -> tuple[int, int]:
    checks = 0
    notes = 0
    for group in CONTENT_GROUPS:
        for item in data.get(group, []):
            if item.get("check"):
                checks += 1
            if item.get("note"):
                notes += 1
    return checks, notes


def _write_lesson_json(subject_slug: str, lesson_number: int, data: dict) -> None:
    path = _lesson_json_path(subject_slug, lesson_number)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp_path.replace(path)


def _strip_optional_none(item: dict) -> dict:
    cleaned = {}
    for key, value in item.items():
        if key in ("note", "check") and value in (None, False, ""):
            continue
        cleaned[key] = value
    return cleaned


@router.get("/lessons", response_model=list[AdminLessonListItem])
def list_admin_lessons(db: Session = Depends(get_db)) -> list[AdminLessonListItem]:
    subjects = db.scalars(
        select(Subject).options(selectinload(Subject.lessons)).order_by(Subject.display_order)
    ).all()
    items: list[AdminLessonListItem] = []
    for subject in subjects:
        for lesson in sorted(subject.lessons, key=lambda l: l.lesson_number):
            data = _read_lesson_json(subject.slug, lesson.lesson_number)
            if data is None:
                continue
            checks, notes = _count_flags(data)
            items.append(
                AdminLessonListItem(
                    subject=subject.slug,
                    subject_name=subject.name,
                    number=lesson.lesson_number,
                    title=data.get("title") or lesson.title,
                    verified=bool(data.get("verified", False)),
                    sections_count=len(data.get("sections", [])),
                    check_count=checks,
                    notes_count=notes,
                    page_range=data.get("page_range"),
                )
            )
    return items


@router.get("/lessons/{subject_slug}/{lesson_number}")
def get_admin_lesson(subject_slug: str, lesson_number: int) -> dict:
    slug = subject_slug.strip().lower()
    if slug not in ALLOWED_SUBJECTS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    data = _read_lesson_json(slug, lesson_number)
    if data is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson file not found")
    return data


@router.put("/lessons/{subject_slug}/{lesson_number}")
def update_admin_lesson(
    subject_slug: str,
    lesson_number: int,
    body: AdminLessonUpdateRequest,
    db: Session = Depends(get_db),
) -> dict:
    slug = subject_slug.strip().lower()
    if slug not in ALLOWED_SUBJECTS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    existing = _read_lesson_json(slug, lesson_number)
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson file not found")

    updated = {
        **existing,
        "title": body.title.strip(),
        "sections": [_strip_optional_none(item.model_dump()) for item in body.sections],
        "words": [_strip_optional_none(item.model_dump()) for item in body.words],
        "people": [_strip_optional_none(item.model_dump()) for item in body.people],
        "timeline": [_strip_optional_none(item.model_dump()) for item in body.timeline],
        "mcq": [_strip_optional_none(item.model_dump()) for item in body.mcq],
        "fill": [_strip_optional_none(item.model_dump()) for item in body.fill],
        "statements": [_strip_optional_none(item.model_dump()) for item in body.statements],
        "match": [_strip_optional_none(item.model_dump()) for item in body.match],
        "written": [_strip_optional_none(item.model_dump()) for item in body.written],
    }
    _write_lesson_json(slug, lesson_number, updated)

    lesson_row = db.scalar(
        select(Lesson)
        .join(Subject)
        .where(Subject.slug == slug, Lesson.lesson_number == lesson_number)
    )
    if lesson_row is not None:
        lesson_row.title = updated["title"]
        db.commit()

    return updated


@router.post("/lessons/{subject_slug}/{lesson_number}/verify")
def verify_admin_lesson(
    subject_slug: str,
    lesson_number: int,
    body: AdminVerifyRequest,
    db: Session = Depends(get_db),
) -> dict:
    slug = subject_slug.strip().lower()
    if slug not in ALLOWED_SUBJECTS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    existing = _read_lesson_json(slug, lesson_number)
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson file not found")

    existing["verified"] = body.verified
    _write_lesson_json(slug, lesson_number, existing)

    lesson_row = db.scalar(
        select(Lesson)
        .join(Subject)
        .where(Subject.slug == slug, Lesson.lesson_number == lesson_number)
    )
    if lesson_row is not None:
        lesson_row.is_published = body.verified
        db.commit()

    return {"subject": slug, "number": lesson_number, "verified": body.verified}
