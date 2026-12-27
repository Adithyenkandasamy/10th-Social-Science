from datetime import datetime
import json
import logging
from pathlib import Path
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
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
    PracticeStateOut,
    SubjectDetailOut,
    SubjectOut,
    WrittenItemStateOut,
)
from app.security import get_current_user, get_optional_user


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
        logging.getLogger(__name__).exception("Could not read lesson file %s", path)
        return None


def _require_lesson_data(subject_slug: str, lesson_number: int) -> dict:
    slug = subject_slug.strip().lower()
    if slug not in ALLOWED_SUBJECTS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    data = _read_lesson_json(slug, lesson_number)
    if data is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This lesson is not added yet")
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
) -> LessonSummaryOut:
    data = _read_lesson_json(subject_slug, lesson.lesson_number)
    has_content = data is not None

    return LessonSummaryOut(
        id=lesson.id,
        lesson_number=lesson.lesson_number,
        slug=lesson.slug,
        title=lesson.title,
        is_published=has_content,
        has_content=has_content,
        can_open=has_content,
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


def _count_available(subject_slug: str, lessons: list[Lesson]) -> int:
    return sum(1 for lesson in lessons if _read_lesson_json(subject_slug, lesson.lesson_number) is not None)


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
            published_count=_count_available(subject.slug, subject.lessons),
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
        published_count=_count_available(subject.slug, ordered_lessons),
        completion_pct=_compute_subject_completion(ordered_lessons, progress_map),
        lessons=[
            _to_lesson_out(subject.slug, lesson, progress_map.get(lesson.id))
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
            output.append(_to_lesson_out(subj.slug, lesson, progress_map.get(lesson.id)))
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


def _parse_completed_flashcards(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            seen: list[str] = []
            seen_set: set[str] = set()
            for item in parsed:
                if isinstance(item, str) and item and item not in seen_set:
                    seen_set.add(item)
                    seen.append(item)
            return seen
    except (json.JSONDecodeError, ValueError, TypeError):
        pass
    return []


def _empty_practice_state() -> dict:
    return {"mcq": {}, "fill": {}, "stmt": {}, "match": {}, "match_checked": False}


def _parse_practice_state(raw: str | None) -> dict:
    state = _empty_practice_state()
    if not raw:
        return state
    try:
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            return state
        for key in ("mcq", "stmt", "match"):
            val = parsed.get(key)
            if isinstance(val, dict):
                state[key] = {
                    str(k): str(v)
                    for k, v in val.items()
                    if str(k).isdigit() and isinstance(v, str)
                }
        fill_val = parsed.get("fill")
        if isinstance(fill_val, dict):
            clean_fill: dict[str, dict] = {}
            for k, v in fill_val.items():
                if str(k).isdigit() and isinstance(v, dict):
                    clean_fill[str(k)] = {
                        "text": str(v.get("text", "")),
                        "checked": bool(v.get("checked", False)),
                    }
            state["fill"] = clean_fill
        state["match_checked"] = bool(parsed.get("match_checked", False))
    except (json.JSONDecodeError, ValueError, TypeError):
        pass
    return state


def _parse_written_state(raw: str | None) -> dict[str, dict]:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            return {}
        clean: dict[str, dict] = {}
        for k, v in parsed.items():
            if str(k).isdigit() and isinstance(v, dict):
                clean[str(k)] = {
                    "draft": str(v.get("draft", "")),
                    "revealed": bool(v.get("revealed", False)),
                    "completed": bool(v.get("completed", False)),
                }
        return clean
    except (json.JSONDecodeError, ValueError, TypeError):
        return {}


def _compute_percentages(
    lesson_data: dict,
    done_sections: set[int],
    done_flashcards: list[str],
    practice_state: dict,
    written_state: dict[str, dict],
) -> tuple[int, int, int, int, int]:
    sections = lesson_data.get("sections", [])
    valid_sections = {idx for idx in done_sections if 0 <= idx < len(sections)}
    learn_pct = min(100, round((len(valid_sections) / len(sections)) * 100)) if sections else 0

    words = lesson_data.get("words", [])
    valid_words = {w.get("word") for w in words if isinstance(w, dict) and w.get("word")}
    done_words = {w for w in done_flashcards if w in valid_words}
    remember_pct = min(100, round((len(done_words) / len(words)) * 100)) if words else 0

    mcq_list = lesson_data.get("mcq", [])
    fill_list = lesson_data.get("fill", [])
    stmt_list = lesson_data.get("statements", [])
    match_list = lesson_data.get("match", [])

    done_mcq = sum(
        1
        for k, v in practice_state.get("mcq", {}).items()
        if k.isdigit() and 0 <= int(k) < len(mcq_list) and bool(v)
    )
    done_fill = sum(
        1
        for k, v in practice_state.get("fill", {}).items()
        if k.isdigit()
        and 0 <= int(k) < len(fill_list)
        and isinstance(v, dict)
        and v.get("checked") is True
    )
    done_stmt = sum(
        1
        for k, v in practice_state.get("stmt", {}).items()
        if k.isdigit() and 0 <= int(k) < len(stmt_list) and bool(v)
    )
    done_match = (
        sum(
            1
            for i in range(len(match_list))
            if bool(practice_state.get("match", {}).get(str(i), ""))
        )
        if practice_state.get("match_checked")
        else 0
    )

    total_exercises = len(mcq_list) + len(fill_list) + len(stmt_list) + len(match_list)
    done_exercises = done_mcq + done_fill + done_stmt + done_match
    practice_pct = (
        min(100, round((done_exercises / total_exercises) * 100)) if total_exercises > 0 else 0
    )

    written_list = lesson_data.get("written", [])
    done_written = sum(
        1
        for k, v in written_state.items()
        if k.isdigit()
        and 0 <= int(k) < len(written_list)
        and isinstance(v, dict)
        and v.get("completed") is True
    )
    write_pct = min(100, round((done_written / len(written_list)) * 100)) if written_list else 0

    total_pct = round(0.4 * learn_pct + 0.2 * remember_pct + 0.2 * practice_pct + 0.2 * write_pct)
    return learn_pct, remember_pct, practice_pct, write_pct, total_pct


def _serialize_progress_dict(progress: LessonProgress | None, answered_keys_today: list[str] | None = None) -> dict:
    practice_dict = _parse_practice_state(progress.practice_state if progress else None)
    written_dict = _parse_written_state(progress.written_state if progress else None)
    out = {
        "learn_pct": progress.learn_pct if progress else 0,
        "remember_pct": progress.remember_pct if progress else 0,
        "practice_pct": progress.practice_pct if progress else 0,
        "write_pct": progress.write_pct if progress else 0,
        "total_pct": progress.total_pct if progress else 0,
        "completed_sections": _parse_completed_sections(
            progress.completed_sections if progress else "[]"
        ),
        "completed_flashcards": _parse_completed_flashcards(
            progress.completed_flashcards if progress else "[]"
        ),
        "practice_state": PracticeStateOut.model_validate(practice_dict).model_dump(),
        "written_state": {
            k: WrittenItemStateOut.model_validate(v).model_dump()
            for k, v in written_dict.items()
        },
    }
    if answered_keys_today is not None:
        out["answered_keys_today"] = answered_keys_today
    return out


@router.get("/lessons/{subject_slug}/{lesson_number}")
def get_lesson_content(
    subject_slug: str,
    lesson_number: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    slug = subject_slug.strip().lower()
    data = _require_lesson_data(slug, lesson_number)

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
        "progress": _serialize_progress_dict(progress, answered_keys_today=answered_keys_today),
    }


@router.get("/lessons/{subject_slug}/{lesson_number}/images/{filename}")
def get_lesson_image(
    subject_slug: str,
    lesson_number: int,
    filename: str,
    current_user: User = Depends(get_current_user),
) -> FileResponse:
    slug = subject_slug.strip().lower()
    _require_lesson_data(slug, lesson_number)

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
    lesson_data = _require_lesson_data(slug, lesson_number)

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
        ).with_for_update()
    )
    if progress is None:
        progress = LessonProgress(
            user_id=current_user.id,
            lesson_id=lesson_row.id,
            completed_sections="[]",
            completed_flashcards="[]",
            practice_state="{}",
            written_state="{}",
        )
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

    done_flashcards = _parse_completed_flashcards(progress.completed_flashcards)
    if body.completed_flashcard is not None:
        word_lookup = {
            w["word"].strip().lower(): w["word"]
            for w in lesson_data.get("words", [])
            if isinstance(w, dict) and w.get("word")
        }
        canonical_word = word_lookup.get(body.completed_flashcard.strip().lower())
        if canonical_word is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Flashcard word not found in lesson",
            )
        if canonical_word not in done_flashcards:
            done_flashcards.append(canonical_word)

    practice_state = _parse_practice_state(progress.practice_state)
    if body.practice_items:
        mcq_list = lesson_data.get("mcq", [])
        fill_list = lesson_data.get("fill", [])
        stmt_list = lesson_data.get("statements", [])
        match_list = lesson_data.get("match", [])

        for item in body.practice_items:
            idx_str = str(item.index)
            if item.kind == "mcq":
                if item.index >= len(mcq_list):
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="MCQ index out of range")
                if item.answer not in mcq_list[item.index].get("options", []):
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid MCQ option")
                practice_state["mcq"][idx_str] = item.answer
            elif item.kind == "fill":
                if item.index >= len(fill_list):
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Fill index out of range")
                existing_fill = practice_state["fill"].get(idx_str, {})
                practice_state["fill"][idx_str] = {
                    "text": item.answer,
                    "checked": bool(item.checked),
                }
                if not item.checked and existing_fill.get("checked") and existing_fill.get("text") == item.answer:
                    practice_state["fill"][idx_str]["checked"] = True
            elif item.kind == "stmt":
                if item.index >= len(stmt_list):
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Statement index out of range")
                if item.answer not in stmt_list[item.index].get("options", []):
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid statement option")
                practice_state["stmt"][idx_str] = item.answer
            elif item.kind == "match":
                if item.index >= len(match_list):
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Match index out of range")
                practice_state["match"][idx_str] = item.answer

    if body.match_checked is not None:
        practice_state["match_checked"] = bool(body.match_checked)

    written_state = _parse_written_state(progress.written_state)
    if body.written_item is not None:
        written_list = lesson_data.get("written", [])
        if body.written_item.index >= len(written_list):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Written question index out of range")
        idx_str = str(body.written_item.index)
        entry = written_state.get(idx_str, {"draft": "", "revealed": False, "completed": False})
        if body.written_item.draft is not None:
            entry["draft"] = body.written_item.draft
        if body.written_item.revealed is True:
            if len(entry["draft"].strip()) < 3:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Write at least a few words before revealing the model answer",
                )
            entry["revealed"] = True
        if body.written_item.completed is True:
            if len(entry["draft"].strip()) < 3:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Write your answer before marking as practiced",
                )
            entry["revealed"] = True
            entry["completed"] = True
        elif body.written_item.completed is False:
            entry["completed"] = False
        written_state[idx_str] = entry

    learn_pct, remember_pct, practice_pct, write_pct, total_pct = _compute_percentages(
        lesson_data,
        done_sections,
        done_flashcards,
        practice_state,
        written_state,
    )

    progress.completed_sections = json.dumps(sorted(done_sections))
    progress.completed_flashcards = json.dumps(done_flashcards)
    progress.practice_state = json.dumps(practice_state)
    progress.written_state = json.dumps(written_state)
    progress.learn_pct = learn_pct
    progress.remember_pct = remember_pct
    progress.practice_pct = practice_pct
    progress.write_pct = write_pct
    progress.total_pct = total_pct

    try:
        db.commit()
    except IntegrityError:
        # Another save created this row first: apply this one on top of it.
        db.rollback()
        return update_lesson_progress(subject_slug, lesson_number, body, db, current_user)
    db.refresh(progress)

    return LessonProgressOut(
        lesson_id=progress.lesson_id,
        **_serialize_progress_dict(progress),
    )
