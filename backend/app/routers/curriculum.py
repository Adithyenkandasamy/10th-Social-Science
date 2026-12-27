from datetime import datetime
import json
from pathlib import Path
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import get_settings
from app.database import get_db
from app.models.curriculum import Lesson, LessonProgress, Subject
from app.models.tracking import ActivityLog
from app.models.user import User
from app.schemas.curriculum import (
    LessonProgressOut,
    LessonProgressUpdate,
    LessonSummaryOut,
    SubjectDetailOut,
    SubjectOut,
)
from app.security import get_current_user, get_optional_user, is_admin_user


router = APIRouter(tags=["curriculum"])

CONTENT_ROOT = Path(__file__).resolve().parents[3] / "content"
ALLOWED_SUBJECTS = {"history", "geography", "civics", "economics"}
ALLOWED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def _lesson_json_path(subject_slug: str, lesson_number: int) -> Path:
    return CONTENT_ROOT / subject_slug / f"{lesson_number:02d}" / "lesson.json"


def _read_lesson_json(subject_slug: str, lesson_number: int) -> dict | None:
    path = _lesson_json_path(subject_slug, lesson_number)
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def _require_lesson_access(subject_slug: str, lesson_number: int, user: User) -> dict:
    slug = subject_slug.strip().lower()
    if slug not in ALLOWED_SUBJECTS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    data = _read_lesson_json(slug, lesson_number)
    if data is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This lesson is not added yet")

    if not data.get("verified", False) and not is_admin_user(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This lesson is not verified yet",
        )
    return data


def _progress_map_for_user(db: Session, user: User | None) -> dict[int, LessonProgress]:
    if user is None:
        return {}
    rows = db.scalars(select(LessonProgress).where(LessonProgress.user_id == user.id)).all()
    return {row.lesson_id: row for row in rows}


def _to_lesson_out(
    subject_slug: str,
    lesson: Lesson,
    progress: LessonProgress | None,
    user: User | None,
) -> LessonSummaryOut:
    data = _read_lesson_json(subject_slug, lesson.lesson_number)
    has_content = data is not None
    is_published = bool(data.get("verified", False)) if data is not None else lesson.is_published
    can_open = has_content and (is_published or is_admin_user(user))

    return LessonSummaryOut(
        id=lesson.id,
        lesson_number=lesson.lesson_number,
        slug=lesson.slug,
        title=lesson.title,
        is_published=is_published,
        has_content=has_content,
        can_open=can_open,
        has_map=lesson.has_map,
        learn_pct=progress.learn_pct if progress else 0,
        remember_pct=progress.remember_pct if progress else 0,
        practice_pct=progress.practice_pct if progress else 0,
        write_pct=progress.write_pct if progress else 0,
        total_pct=progress.total_pct if progress else 0,
    )


def _compute_subject_completion(lessons, progress_map: dict[int, LessonProgress]) -> int:
    if not lessons:
        return 0
    total = sum(progress_map[l.id].total_pct if l.id in progress_map else 0 for l in lessons)
    return round(total / len(lessons))


def _count_published(subject_slug: str, lessons: list[Lesson]) -> int:
    count = 0
    for lesson in lessons:
        data = _read_lesson_json(subject_slug, lesson.lesson_number)
        if data is not None:
            if data.get("verified", False):
                count += 1
        elif lesson.is_published:
            count += 1
    return count


@router.get("/subjects", response_model=list[SubjectOut])
def list_subjects(
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> list[SubjectOut]:
    subjects = db.scalars(
        select(Subject).options(selectinload(Subject.lessons)).order_by(Subject.display_order)
    ).all()
    progress_map = _progress_map_for_user(db, current_user)

    return [
        SubjectOut(
            id=subject.id,
            slug=subject.slug,
            name=subject.name,
            color_token=subject.color_token,
            display_order=subject.display_order,
            lesson_count=len(subject.lessons),
            published_count=_count_published(subject.slug, subject.lessons),
            completion_pct=_compute_subject_completion(subject.lessons, progress_map),
        )
        for subject in subjects
    ]


@router.get("/subjects/{slug}", response_model=SubjectDetailOut)
def get_subject(
    slug: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> SubjectDetailOut:
    subject = db.scalar(
        select(Subject)
        .options(selectinload(Subject.lessons))
        .where(Subject.slug == slug.strip().lower())
    )
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    progress_map = _progress_map_for_user(db, current_user)
    ordered_lessons = sorted(subject.lessons, key=lambda item: item.lesson_number)

    return SubjectDetailOut(
        id=subject.id,
        slug=subject.slug,
        name=subject.name,
        color_token=subject.color_token,
        display_order=subject.display_order,
        lesson_count=len(ordered_lessons),
        published_count=_count_published(subject.slug, ordered_lessons),
        completion_pct=_compute_subject_completion(ordered_lessons, progress_map),
        lessons=[
            _to_lesson_out(subject.slug, lesson, progress_map.get(lesson.id), current_user)
            for lesson in ordered_lessons
        ],
    )


@router.get("/lessons", response_model=list[LessonSummaryOut])
def list_lessons(
    subject: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> list[LessonSummaryOut]:
    subjects = db.scalars(
        select(Subject).options(selectinload(Subject.lessons)).order_by(Subject.display_order)
    ).all()
    if subject:
        target = subject.strip().lower()
        subjects = [item for item in subjects if item.slug == target]

    progress_map = _progress_map_for_user(db, current_user)
    output: list[LessonSummaryOut] = []
    for subj in subjects:
        for lesson in sorted(subj.lessons, key=lambda item: item.lesson_number):
            output.append(_to_lesson_out(subj.slug, lesson, progress_map.get(lesson.id), current_user))
    return output


def _parse_completed_sections(raw: str | None) -> list[int]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return sorted({int(x) for x in parsed if isinstance(x, int) and x >= 0})
    except (json.JSONDecodeError, ValueError, TypeError):
        pass
    return []


@router.get("/lessons/{subject_slug}/{lesson_number}")
def get_lesson_content(
    subject_slug: str,
    lesson_number: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    slug = subject_slug.strip().lower()
    data = _require_lesson_access(slug, lesson_number, current_user)

    lesson_row = db.scalar(
        select(Lesson)
        .join(Subject)
        .where(Subject.slug == slug, Lesson.lesson_number == lesson_number)
    )
    progress = None
    answered_keys_today: list[str] = []
    if lesson_row is not None:
        progress = db.scalar(
            select(LessonProgress).where(
                LessonProgress.user_id == current_user.id,
                LessonProgress.lesson_id == lesson_row.id,
            )
        )
        today_ist = datetime.now(ZoneInfo("Asia/Kolkata")).date()
        today_logs = db.scalars(
            select(ActivityLog).where(
                ActivityLog.user_id == current_user.id,
                ActivityLog.lesson_id == lesson_row.id,
                ActivityLog.kind == "question",
                ActivityLog.activity_date == today_ist,
                ActivityLog.item_key.is_not(None),
            )
        ).all()
        answered_keys_today = sorted({row.item_key for row in today_logs if row.item_key})

    return {
        **data,
        "is_admin_preview": not data.get("verified", False) and is_admin_user(current_user),
        "progress": {
            "learn_pct": progress.learn_pct if progress else 0,
            "remember_pct": progress.remember_pct if progress else 0,
            "practice_pct": progress.practice_pct if progress else 0,
            "write_pct": progress.write_pct if progress else 0,
            "total_pct": progress.total_pct if progress else 0,
            "completed_sections": _parse_completed_sections(
                progress.completed_sections if progress else "[]"
            ),
            "answered_keys_today": answered_keys_today,
        },
    }


@router.get("/lessons/{subject_slug}/{lesson_number}/images/{filename}")
def get_lesson_image(
    subject_slug: str,
    lesson_number: int,
    filename: str,
    current_user: User = Depends(get_current_user),
) -> FileResponse:
    slug = subject_slug.strip().lower()
    _require_lesson_access(slug, lesson_number, current_user)

    if Path(filename).name != filename or Path(filename).suffix.lower() not in ALLOWED_IMAGE_EXTS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid image filename")

    img_path = CONTENT_ROOT / slug / f"{lesson_number:02d}" / "images" / filename
    if not img_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found")
    return FileResponse(img_path)


@router.post("/lessons/{subject_slug}/{lesson_number}/progress", response_model=LessonProgressOut)
def update_lesson_progress(
    subject_slug: str,
    lesson_number: int,
    body: LessonProgressUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LessonProgressOut:
    slug = subject_slug.strip().lower()
    lesson_data = _require_lesson_access(slug, lesson_number, current_user)

    lesson_row = db.scalar(
        select(Lesson)
        .join(Subject)
        .where(Subject.slug == slug, Lesson.lesson_number == lesson_number)
    )
    if lesson_row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson record not found")

    progress = db.scalar(
        select(LessonProgress).where(
            LessonProgress.user_id == current_user.id,
            LessonProgress.lesson_id == lesson_row.id,
        )
    )
    if progress is None:
        progress = LessonProgress(user_id=current_user.id, lesson_id=lesson_row.id, completed_sections="[]")
        db.add(progress)

    done_sections = set(_parse_completed_sections(progress.completed_sections))
    if body.completed_section_index is not None:
        total_sections = len(lesson_data.get("sections", []))
        if body.completed_section_index >= total_sections:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Section index out of range",
            )
        done_sections.add(body.completed_section_index)
        progress.completed_sections = json.dumps(sorted(done_sections))
        computed_learn = min(100, round((len(done_sections) / max(1, total_sections)) * 100))
        progress.learn_pct = max(progress.learn_pct or 0, computed_learn)
    elif body.learn_pct is not None:
        progress.learn_pct = max(progress.learn_pct or 0, body.learn_pct)
    if body.remember_pct is not None:
        progress.remember_pct = max(progress.remember_pct or 0, body.remember_pct)
    if body.practice_pct is not None:
        progress.practice_pct = max(progress.practice_pct or 0, body.practice_pct)
    if body.write_pct is not None:
        progress.write_pct = max(progress.write_pct or 0, body.write_pct)

    progress.total_pct = round(
        0.4 * (progress.learn_pct or 0)
        + 0.2 * (progress.remember_pct or 0)
        + 0.2 * (progress.practice_pct or 0)
        + 0.2 * (progress.write_pct or 0)
    )

    db.commit()
    db.refresh(progress)

    return LessonProgressOut(
        lesson_id=progress.lesson_id,
        learn_pct=progress.learn_pct,
        remember_pct=progress.remember_pct,
        practice_pct=progress.practice_pct,
        write_pct=progress.write_pct,
        total_pct=progress.total_pct,
        completed_sections=_parse_completed_sections(progress.completed_sections),
    )
