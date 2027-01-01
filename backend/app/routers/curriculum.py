from datetime import timedelta
import json
from pathlib import Path
import random
import threading
import time
from uuid import uuid4
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.cache import (
    _CACHE_MISS,
    cache_get_json,
    cache_set_json,
    invalidate_user_cache,
    l1_get,
    l1_set,
    register_cache_reset_hook,
)
from app.database import get_db
from app.models.curriculum import Lesson, LessonProgress, Subject
from app.models.tracking import ActivityLog, DailySummary
from app.models.user import User
from app.points import award_points, record_daily_item, record_daily_items, today_ist
from app.schemas.curriculum import (
    FiveMarkStateOut,
    HomeOut,
    HomeRecentLessonOut,
    HomeTaskOut,
    LessonProgressOut,
    LessonProgressUpdate,
    LessonSummaryOut,
    MapStateOut,
    PracticeAnswerEntryOut,
    PracticeStateOut,
    RememberStateOut,
    RevisionItemOut,
    StarDetailsOut,
    SubjectDetailOut,
    SubjectOut,
    TestOptionLessonOut,
    TestOptionsOut,
    TestOptionSubjectOut,
    TestPaperOut,
    TestQuestionOut,
    TestQuestionResultOut,
    TestStartRequest,
    TestSubmitRequest,
    TestSubmitResultOut,
    TwoMarkStateOut,
    WrittenItemStateOut,
)
from app.security import get_current_mutable_user, get_current_user, get_optional_user


router = APIRouter(tags=["curriculum"])

CONTENT_ROOT = Path(__file__).resolve().parents[3] / "content"
ALLOWED_SUBJECTS = {"history", "geography", "civics", "economics"}
ALLOWED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def _item_id(prefix: str, item: dict | object, idx: int) -> str:
    if isinstance(item, dict) and isinstance(item.get("id"), str) and item["id"].strip():
        return item["id"].strip()
    return f"{prefix}-{idx}"


def _lesson_json_path(subject_slug: str, lesson_number: int) -> Path:
    return CONTENT_ROOT / subject_slug / f"{lesson_number:02d}" / "lesson.json"


def _read_lesson_json(subject_slug: str, lesson_number: int) -> dict | None:
    path = _lesson_json_path(subject_slug, lesson_number)
    l1_key = f"l1:lesson:json:{path}"
    cached_l1 = l1_get(l1_key)
    if cached_l1 is not _CACHE_MISS:
        return cached_l1 if isinstance(cached_l1, dict) else None

    cache_key = f"lesson:json:{path}"
    cached = cache_get_json(cache_key)
    if isinstance(cached, dict):
        l1_set(l1_key, cached, ttl_seconds=3600)
        return cached
    if not path.is_file():
        l1_set(l1_key, None, ttl_seconds=60)
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            cache_set_json(cache_key, data, ttl_seconds=3600)
            l1_set(l1_key, data, ttl_seconds=3600)
        return data
    except (OSError, json.JSONDecodeError):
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


def _parse_completed_sections(raw: str | None, lesson_data: dict | None = None) -> list[str]:
    if not raw:
        return []
    sec_list = (lesson_data or {}).get("sections", [])
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            out: list[str] = []
            seen: set[str] = set()
            for x in parsed:
                sid: str | None = None
                if isinstance(x, int) and 0 <= x < len(sec_list):
                    sid = _item_id("sec", sec_list[x], x)
                elif isinstance(x, int) and x >= 0:
                    sid = f"sec-{x}"
                elif isinstance(x, str) and x.strip():
                    sid = x.strip()
                if sid and sid not in seen:
                    seen.add(sid)
                    out.append(sid)
            return out
    except (json.JSONDecodeError, ValueError, TypeError):
        pass
    return []


def _parse_completed_flashcards(raw: str | None, lesson_data: dict | None = None) -> list[str]:
    if not raw:
        return []
    words = (lesson_data or {}).get("words", [])
    word_to_id = {
        w["word"].strip().lower(): _item_id("word", w, idx)
        for idx, w in enumerate(words)
        if isinstance(w, dict) and w.get("word")
    }
    valid_ids = {_item_id("word", w, idx) for idx, w in enumerate(words)}
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            seen: list[str] = []
            seen_set: set[str] = set()
            for item in parsed:
                if not isinstance(item, str) or not item.strip():
                    continue
                cid = item.strip()
                if cid not in valid_ids:
                    cid = word_to_id.get(cid.lower(), cid)
                if cid not in seen_set:
                    seen_set.add(cid)
                    seen.append(cid)
            return seen
    except (json.JSONDecodeError, ValueError, TypeError):
        pass
    return []


def _empty_practice_state() -> dict:
    return {
        "answers": {},
        "need_again": [],
        "mcq": {},
        "fill": {},
        "stmt": {},
        "match": {},
        "match_checked": False,
    }


def _parse_practice_state(raw: str | None, lesson_data: dict | None = None) -> dict:
    state = _empty_practice_state()
    if not raw:
        return state
    data = lesson_data or {}
    try:
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            return state
        raw_answers = parsed.get("answers")
        if isinstance(raw_answers, dict):
            for k, v in raw_answers.items():
                if isinstance(k, str) and k and isinstance(v, dict):
                    state["answers"][k] = {
                        "answer": str(v.get("answer", "")),
                        "correct": bool(v.get("correct", False)),
                        "attempts": int(v.get("attempts", 1) or 1),
                    }
        raw_need = parsed.get("need_again")
        if isinstance(raw_need, list):
            seen: set[str] = set()
            for item_id in raw_need:
                if isinstance(item_id, str) and item_id and item_id not in seen:
                    seen.add(item_id)
                    state["need_again"].append(item_id)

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

        # Backfill `answers` from legacy index keys if present
        mcq_list = data.get("mcq", [])
        for k, v in state["mcq"].items():
            idx = int(k)
            qid = _item_id("mcq", mcq_list[idx], idx) if idx < len(mcq_list) else f"mcq-{idx}"
            if qid not in state["answers"] and v:
                expected = mcq_list[idx].get("answer") if idx < len(mcq_list) else None
                state["answers"][qid] = {"answer": v, "correct": v == expected if expected else False, "attempts": 1}

        fill_list = data.get("fill", [])
        for k, v in state["fill"].items():
            idx = int(k)
            qid = _item_id("fill", fill_list[idx], idx) if idx < len(fill_list) else f"fill-{idx}"
            if qid not in state["answers"] and v.get("checked"):
                state["answers"][qid] = {"answer": v.get("text", ""), "correct": False, "attempts": 1}

        stmt_list = data.get("statements", [])
        for k, v in state["stmt"].items():
            idx = int(k)
            qid = _item_id("stmt", stmt_list[idx], idx) if idx < len(stmt_list) else f"stmt-{idx}"
            if qid not in state["answers"] and v:
                expected = stmt_list[idx].get("answer") if idx < len(stmt_list) else None
                state["answers"][qid] = {"answer": v, "correct": v == expected if expected else False, "attempts": 1}

        if state["match_checked"]:
            match_list = data.get("match", [])
            for k, v in state["match"].items():
                idx = int(k)
                qid = _item_id("match", match_list[idx], idx) if idx < len(match_list) else f"match-{idx}"
                if qid not in state["answers"] and v:
                    expected = match_list[idx].get("right") if idx < len(match_list) else None
                    state["answers"][qid] = {"answer": v, "correct": v == expected if expected else False, "attempts": 1}
    except (json.JSONDecodeError, ValueError, TypeError):
        pass
    return state


def _parse_written_state(raw: str | None, lesson_data: dict | None = None) -> dict[str, dict]:
    if not raw:
        return {}
    written_list = (lesson_data or {}).get("written", [])
    try:
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            return {}
        clean: dict[str, dict] = {}
        for k, v in parsed.items():
            if not isinstance(v, dict):
                continue
            if str(k).isdigit():
                idx = int(k)
                qid = _item_id("written", written_list[idx], idx) if idx < len(written_list) else f"written-{idx}"
            else:
                qid = str(k)
            status_val = v.get("status")
            if status_val not in ("got_it", "need_again"):
                status_val = "got_it" if v.get("completed") else None
            clean[qid] = {
                "revealed_points": [str(p) for p in v.get("revealed_points", []) if isinstance(p, str)],
                "arranged": bool(v.get("arranged", False)),
                "trick_shown": bool(v.get("trick_shown", False)),
                "status": status_val,
                "completed": bool(v.get("completed", False) or status_val == "got_it"),
                "draft": str(v.get("draft", "")),
                "revealed": bool(v.get("revealed", False)),
            }
        return clean
    except (json.JSONDecodeError, ValueError, TypeError):
        return {}


def _parse_remember_state(raw: str | None) -> dict:
    state = {
        "timeline_explored": [],
        "timeline_match_done": False,
        "timeline_order_done": False,
        "timeline_attempts": {},
    }
    if not raw:
        return state
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            explored = parsed.get("timeline_explored", [])
            if isinstance(explored, list):
                state["timeline_explored"] = sorted({str(x) for x in explored if isinstance(x, str) and x})
            state["timeline_match_done"] = bool(parsed.get("timeline_match_done", False))
            state["timeline_order_done"] = bool(parsed.get("timeline_order_done", False))
            attempts = parsed.get("timeline_attempts", {})
            if isinstance(attempts, dict):
                state["timeline_attempts"] = {str(k): int(v) for k, v in attempts.items()}
    except (json.JSONDecodeError, ValueError, TypeError):
        pass
    return state


def _parse_map_state(raw: str | None) -> dict:
    state = {"checked_ids": [], "correct_ids": [], "attempts": {}, "completed": False}
    if not raw:
        return state
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            for field in ("checked_ids", "correct_ids"):
                vals = parsed.get(field, [])
                if isinstance(vals, list):
                    state[field] = sorted({str(x) for x in vals if isinstance(x, str) and x})
            attempts = parsed.get("attempts", {})
            if isinstance(attempts, dict):
                state["attempts"] = {str(k): int(v) for k, v in attempts.items()}
            state["completed"] = bool(parsed.get("completed", False))
    except (json.JSONDecodeError, ValueError, TypeError):
        pass
    return state


def _parse_two_mark_state(raw: str | None) -> dict:
    state = {"flashcards_known": [], "bowl_solved": [], "bowl_attempts": {}}
    if not raw:
        return state
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            for field in ("flashcards_known", "bowl_solved"):
                vals = parsed.get(field, [])
                if isinstance(vals, list):
                    state[field] = sorted({str(x) for x in vals if isinstance(x, str) and x})
            attempts = parsed.get("bowl_attempts", {})
            if isinstance(attempts, dict):
                state["bowl_attempts"] = {str(k): int(v) for k, v in attempts.items()}
    except (json.JSONDecodeError, ValueError, TypeError):
        pass
    return state


def _parse_five_mark_state(raw: str | None) -> dict:
    state = {
        "studied_ids": [],
        "match_done": [],
        "choose_done": [],
        "arrange_done": [],
        "attempts": {},
    }
    if not raw:
        return state
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            for field in ("studied_ids", "match_done", "choose_done", "arrange_done"):
                vals = parsed.get(field, [])
                if isinstance(vals, list):
                    state[field] = sorted({str(x) for x in vals if isinstance(x, str) and x})
            attempts = parsed.get("attempts", {})
            if isinstance(attempts, dict):
                state["attempts"] = {str(k): int(v) for k, v in attempts.items()}
    except (json.JSONDecodeError, ValueError, TypeError):
        pass
    return state


def _parse_points_awarded(raw: str | None) -> dict[str, int]:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return {str(k): int(v) for k, v in parsed.items() if isinstance(k, str)}
    except (json.JSONDecodeError, ValueError, TypeError):
        pass
    return {}


def _extract_revision_ids(practice_state: dict, written_state: dict[str, dict]) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for item_id in practice_state.get("need_again", []):
        if item_id not in seen:
            seen.add(item_id)
            out.append(item_id)
    for qid, entry in written_state.items():
        if entry.get("status") == "need_again" and qid not in seen:
            seen.add(qid)
            out.append(qid)
    return out


def _compute_metrics(
    lesson_data: dict,
    done_section_ids: list[str],
    done_flashcard_ids: list[str],
    practice_state: dict,
    written_state: dict[str, dict],
    remember_state: dict,
    map_state: dict,
) -> tuple[int, int, int, int, int, int, dict[str, bool]]:
    sections = lesson_data.get("sections", [])
    valid_section_ids = {_item_id("sec", s, i) for i, s in enumerate(sections)}
    matched_sections = {sid for sid in done_section_ids if sid in valid_section_ids}
    learn_pct = min(100, round((len(matched_sections) / len(sections)) * 100)) if sections else 100

    words = lesson_data.get("words", [])
    valid_word_ids = {_item_id("word", w, i) for i, w in enumerate(words)}
    matched_words = {wid for wid in done_flashcard_ids if wid in valid_word_ids}
    if words:
        remember_pct = min(100, round((len(matched_words) / len(words)) * 100))
    else:
        remember_pct = 100 if remember_state.get("timeline_order_done") else 0

    mcq_list = lesson_data.get("mcq", [])
    fill_list = lesson_data.get("fill", [])
    stmt_list = lesson_data.get("statements", [])
    match_list = lesson_data.get("match", [])

    practice_ids = (
        [_item_id("mcq", item, i) for i, item in enumerate(mcq_list)]
        + [_item_id("fill", item, i) for i, item in enumerate(fill_list)]
        + [_item_id("stmt", item, i) for i, item in enumerate(stmt_list)]
        + [_item_id("match", item, i) for i, item in enumerate(match_list)]
    )
    answers_map = practice_state.get("answers", {})
    answered_practice_ids = {qid for qid in practice_ids if qid in answers_map}
    total_exercises = len(practice_ids)
    practice_pct = (
        min(100, round((len(answered_practice_ids) / total_exercises) * 100))
        if total_exercises > 0
        else 100
    )

    written_list = lesson_data.get("written", [])
    valid_written_ids = {_item_id("written", w, i) for i, w in enumerate(written_list)}
    done_written_ids = {
        qid
        for qid, v in written_state.items()
        if qid in valid_written_ids and isinstance(v, dict) and v.get("completed") is True
    }
    write_pct = min(100, round((len(done_written_ids) / len(written_list)) * 100)) if written_list else 100

    # Don't penalise missing activities in total_pct
    weights = [
        (0.4, learn_pct, bool(sections)),
        (0.2, remember_pct, bool(words)),
        (0.2, practice_pct, total_exercises > 0),
        (0.2, write_pct, bool(written_list)),
    ]
    active_weights = [(w, val) for w, val, exists in weights if exists]
    if active_weights:
        w_sum = sum(w for w, _ in active_weights)
        total_pct = round(sum((w / w_sum) * val for w, val in active_weights))
    else:
        total_pct = 0

    # Three stars: Learn done; all questions done; timeline and map done (skip missing activities)
    learn_star = (len(matched_sections) >= len(sections)) if sections else True
    practice_done = (len(answered_practice_ids) >= total_exercises) if total_exercises > 0 else True
    written_done = (len(done_written_ids) >= len(written_list)) if written_list else True
    questions_star = practice_done and written_done

    timeline_list = lesson_data.get("timeline", [])
    map_locations = (lesson_data.get("map") or {}).get("locations", []) if isinstance(lesson_data.get("map"), dict) else []
    timeline_done = bool(remember_state.get("timeline_order_done")) if timeline_list else True
    map_done = bool(map_state.get("completed")) if map_locations else True
    timeline_map_star = timeline_done and map_done

    stars = int(learn_star) + int(questions_star) + int(timeline_map_star)
    star_details = {
        "learn": learn_star,
        "questions": questions_star,
        "timeline_map": timeline_map_star,
    }
    return learn_pct, remember_pct, practice_pct, write_pct, total_pct, stars, star_details


def _compute_stars_for_row(lesson_data: dict | None, progress: LessonProgress | None) -> int:
    if not lesson_data or not progress:
        return 0
    _, _, _, _, _, stars, _ = _compute_metrics(
        lesson_data,
        _parse_completed_sections(progress.completed_sections, lesson_data),
        _parse_completed_flashcards(progress.completed_flashcards, lesson_data),
        _parse_practice_state(progress.practice_state, lesson_data),
        _parse_written_state(progress.written_state, lesson_data),
        _parse_remember_state(progress.remember_state),
        _parse_map_state(progress.map_state),
    )
    return stars


def _to_lesson_out(
    subject_slug: str,
    lesson: Lesson,
    progress: LessonProgress | None,
) -> LessonSummaryOut:
    data = _read_lesson_json(subject_slug, lesson.lesson_number)
    has_content = data is not None
    map_locs = (data or {}).get("map", {}).get("locations", []) if isinstance((data or {}).get("map"), dict) else []

    return LessonSummaryOut(
        id=lesson.id,
        lesson_number=lesson.lesson_number,
        slug=lesson.slug,
        title=lesson.title,
        is_published=has_content,
        has_content=has_content,
        can_open=has_content,
        has_map=bool(map_locs) or lesson.has_map,
        learn_pct=progress.learn_pct if progress else 0,
        remember_pct=progress.remember_pct if progress else 0,
        practice_pct=progress.practice_pct if progress else 0,
        write_pct=progress.write_pct if progress else 0,
        total_pct=progress.total_pct if progress else 0,
        stars=_compute_stars_for_row(data, progress),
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
    uid_key = str(current_user.id) if current_user else "anon"
    cache_key = f"subjects:{uid_key}"
    cached = cache_get_json(cache_key)
    if isinstance(cached, list) and current_user is not None:
        return [SubjectOut(**item) for item in cached]

    subjects = db.scalars(
        select(Subject).options(selectinload(Subject.lessons)).order_by(Subject.display_order)
    ).all()
    progress_map = _progress_map_for_user(db, current_user)

    out = [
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
    if current_user is not None:
        cache_set_json(cache_key, [item.model_dump() for item in out], ttl_seconds=120)
    return out


@router.get("/subjects/{slug}", response_model=SubjectDetailOut)
def get_subject(
    slug: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> SubjectDetailOut:
    clean_slug = slug.strip().lower()
    uid_key = str(current_user.id) if current_user else "anon"
    cache_key = f"subject:{uid_key}:{clean_slug}"
    cached = cache_get_json(cache_key)
    if isinstance(cached, dict) and current_user is not None:
        return SubjectDetailOut(**cached)

    subject = db.scalar(
        select(Subject)
        .options(selectinload(Subject.lessons))
        .where(Subject.slug == clean_slug)
    )
    if subject is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    progress_map = _progress_map_for_user(db, current_user)
    ordered_lessons = sorted(subject.lessons, key=lambda item: item.lesson_number)

    out = SubjectDetailOut(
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
    if current_user is not None:
        cache_set_json(cache_key, out.model_dump(), ttl_seconds=120)
    return out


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


def _serialize_progress_dict(
    lesson_data: dict,
    progress: LessonProgress | None,
    answered_keys_today: list[str] | None = None,
    points_delta: int = 0,
    user_points: int = 0,
) -> dict:
    done_sec = _parse_completed_sections(progress.completed_sections if progress else "[]", lesson_data)
    done_cards = _parse_completed_flashcards(progress.completed_flashcards if progress else "[]", lesson_data)
    practice_dict = _parse_practice_state(progress.practice_state if progress else None, lesson_data)
    written_dict = _parse_written_state(progress.written_state if progress else None, lesson_data)
    two_mark_dict = _parse_two_mark_state(getattr(progress, "two_mark_state", None) if progress else None)
    five_mark_dict = _parse_five_mark_state(getattr(progress, "five_mark_state", None) if progress else None)
    remember_dict = _parse_remember_state(progress.remember_state if progress else None)
    map_dict = _parse_map_state(progress.map_state if progress else None)
    points_map = _parse_points_awarded(getattr(progress, "points_awarded", None) if progress else None)

    if progress is not None:
        learn_pct, remember_pct, practice_pct, write_pct, total_pct, stars, star_details = _compute_metrics(
            lesson_data, done_sec, done_cards, practice_dict, written_dict, remember_dict, map_dict
        )
    else:
        learn_pct = remember_pct = practice_pct = write_pct = total_pct = stars = 0
        star_details = {"learn": False, "questions": False, "timeline_map": False}

    answers_out = {
        k: PracticeAnswerEntryOut.model_validate(v).model_dump()
        for k, v in practice_dict.get("answers", {}).items()
    }
    practice_out = PracticeStateOut.model_validate({**practice_dict, "answers": answers_out}).model_dump()

    out = {
        "learn_pct": learn_pct,
        "remember_pct": remember_pct,
        "practice_pct": practice_pct,
        "write_pct": write_pct,
        "total_pct": total_pct,
        "stars": stars,
        "star_details": StarDetailsOut.model_validate(star_details).model_dump(),
        "completed_sections": done_sec,
        "completed_flashcards": done_cards,
        "one_mark_studied": bool(getattr(progress, "one_mark_studied", False)) if progress else False,
        "practice_state": practice_out,
        "written_state": {
            k: WrittenItemStateOut.model_validate(v).model_dump()
            for k, v in written_dict.items()
        },
        "two_mark_state": TwoMarkStateOut.model_validate(two_mark_dict).model_dump(),
        "five_mark_state": FiveMarkStateOut.model_validate(five_mark_dict).model_dump(),
        "remember_state": RememberStateOut.model_validate(remember_dict).model_dump(),
        "map_state": MapStateOut.model_validate(map_dict).model_dump(),
        "revision_items": _extract_revision_ids(practice_dict, written_dict),
        "points_awarded": points_map,
        "points_delta": points_delta,
        "user_points": user_points,
    }
    if answered_keys_today is not None:
        out["answered_keys_today"] = answered_keys_today
    return out


@router.get("/revision", response_model=list[RevisionItemOut])
def get_revision_list(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[RevisionItemOut]:
    rows = db.scalars(
        select(LessonProgress)
        .options(selectinload(LessonProgress.lesson).selectinload(Lesson.subject))
        .where(LessonProgress.user_id == current_user.id)
    ).all()

    items: list[RevisionItemOut] = []
    for row in rows:
        lesson = row.lesson
        if not lesson or not lesson.subject:
            continue
        subj_slug = lesson.subject.slug
        data = _read_lesson_json(subj_slug, lesson.lesson_number)
        if not data:
            continue
        practice_dict = _parse_practice_state(row.practice_state, data)
        written_dict = _parse_written_state(row.written_state, data)
        rev_ids = _extract_revision_ids(practice_dict, written_dict)
        if not rev_ids:
            continue

        label_lookup: dict[str, tuple[str, str]] = {}
        for kind, key in (("mcq", "mcq"), ("fill", "fill"), ("stmt", "statements"), ("match", "match")):
            for idx, q in enumerate(data.get(key, [])):
                qid = _item_id(kind, q, idx)
                text = q.get("q") or f"{q.get('left', '')} -> {q.get('right', '')}"
                label_lookup[qid] = ("practice", text)
        for idx, w in enumerate(data.get("written", [])):
            qid = _item_id("written", w, idx)
            label_lookup[qid] = ("written", w.get("q", ""))

        for rid in rev_ids:
            item_type, label = label_lookup.get(rid, ("written", rid))
            items.append(
                RevisionItemOut(
                    subject=subj_slug,
                    subject_name=lesson.subject.name,
                    lesson_number=lesson.lesson_number,
                    lesson_title=lesson.title,
                    item_id=rid,
                    item_type="written" if item_type == "written" else "practice",
                    label=label,
                )
            )
    return items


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
        today = today_ist()
        today_logs = db.scalars(
            select(ActivityLog.item_key).where(
                ActivityLog.user_id == current_user.id,
                ActivityLog.lesson_id == lesson_row.id,
                ActivityLog.kind == "question",
                ActivityLog.activity_date == today,
                ActivityLog.item_key.is_not(None),
            )
        ).all()
        answered_keys_today = sorted({key for key in today_logs if key})

    return {
        **data,
        "progress": _serialize_progress_dict(
            data,
            progress,
            answered_keys_today=answered_keys_today,
            user_points=int(current_user.points or 0),
        ),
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

    if Path(filename).name != filename or "/" in filename or "\\" in filename or Path(filename).suffix.lower() not in ALLOWED_IMAGE_EXTS:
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
    current_user: User = Depends(get_current_mutable_user),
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
        )
    )
    if progress is None:
        progress = LessonProgress(
            user_id=current_user.id,
            lesson_id=lesson_row.id,
            completed_sections="[]",
            completed_flashcards="[]",
            practice_state="{}",
            written_state="{}",
            remember_state="{}",
            map_state="{}",
            points_awarded="{}",
            one_mark_studied=False,
            two_mark_state="{}",
            five_mark_state="{}",
        )
        db.add(progress)

    points_awarded = _parse_points_awarded(getattr(progress, "points_awarded", None))
    points_delta = 0

    sections = lesson_data.get("sections", [])
    section_ids_ordered = [_item_id("sec", s, i) for i, s in enumerate(sections)]
    done_section_ids = _parse_completed_sections(progress.completed_sections, lesson_data)
    if body.completed_section_id is not None:
        if body.completed_section_id not in section_ids_ordered:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Section ID not found in lesson")
        if body.completed_section_id not in done_section_ids:
            done_section_ids.append(body.completed_section_id)
        record_daily_item(db, current_user.id, lesson_row.id, "section", body.completed_section_id, True)
    elif body.completed_section_index is not None:
        if body.completed_section_index >= len(sections):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Section index out of range")
        sid = section_ids_ordered[body.completed_section_index]
        if sid not in done_section_ids:
            done_section_ids.append(sid)
        record_daily_item(db, current_user.id, lesson_row.id, "section", sid, True)

    if body.one_mark_studied is not None:
        progress.one_mark_studied = bool(body.one_mark_studied)

    words = lesson_data.get("words", [])
    word_by_id = {_item_id("word", w, i): _item_id("word", w, i) for i, w in enumerate(words)}
    word_by_name = {
        w["word"].strip().lower(): _item_id("word", w, i)
        for i, w in enumerate(words)
        if isinstance(w, dict) and w.get("word")
    }
    done_flashcard_ids = _parse_completed_flashcards(progress.completed_flashcards, lesson_data)
    card_req = body.completed_flashcard_id or body.completed_flashcard
    if card_req is not None:
        cid = word_by_id.get(card_req.strip()) or word_by_name.get(card_req.strip().lower())
        if cid is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Flashcard not found in lesson")
        if cid not in done_flashcard_ids:
            done_flashcard_ids.append(cid)

    practice_state = _parse_practice_state(progress.practice_state, lesson_data)
    mcq_list = lesson_data.get("mcq", [])
    fill_list = lesson_data.get("fill", [])
    stmt_list = lesson_data.get("statements", [])
    match_list = lesson_data.get("match", [])

    if body.practice_answer is not None:
        pa = body.practice_answer
        id_map = {
            "mcq": {_item_id("mcq", item, i): (i, item) for i, item in enumerate(mcq_list)},
            "fill": {_item_id("fill", item, i): (i, item) for i, item in enumerate(fill_list)},
            "stmt": {_item_id("stmt", item, i): (i, item) for i, item in enumerate(stmt_list)},
            "match": {_item_id("match", item, i): (i, item) for i, item in enumerate(match_list)},
        }
        if pa.question_id not in id_map[pa.kind]:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Practice question ID not found")
        idx, qitem = id_map[pa.kind][pa.question_id]
        if pa.kind in ("mcq", "stmt"):
            if pa.answer not in qitem.get("options", []):
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid option selected")
            is_correct = pa.answer == qitem.get("answer")
        elif pa.kind == "fill":
            if qitem.get("options") and pa.answer not in qitem["options"]:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid fill option selected")
            accepted = [qitem.get("answer", "")] + list(qitem.get("accepted") or [])
            norm_input = pa.answer.strip().lower()
            is_correct = any(a.strip().lower() == norm_input for a in accepted if a)
        else:
            is_correct = pa.answer == qitem.get("right")

        prev = practice_state["answers"].get(pa.question_id, {})
        prior_attempts = int(prev.get("attempts", 0))
        practice_state["answers"][pa.question_id] = {
            "answer": pa.answer,
            "correct": is_correct,
            "attempts": prior_attempts + 1,
        }
        points_delta += award_points(points_awarded, f"practice:{pa.question_id}", is_correct, prior_attempts)
        record_daily_item(db, current_user.id, lesson_row.id, "question", f"p:{pa.question_id}", is_correct)
        # Mirror to legacy index maps cleanly for compatibility
        if pa.kind == "mcq":
            practice_state["mcq"][str(idx)] = pa.answer
        elif pa.kind == "stmt":
            practice_state["stmt"][str(idx)] = pa.answer
        elif pa.kind == "fill":
            practice_state["fill"][str(idx)] = {"text": pa.answer, "checked": True}
        elif pa.kind == "match":
            practice_state["match"][str(idx)] = pa.answer

        if pa.need_again is True and pa.question_id not in practice_state["need_again"]:
            practice_state["need_again"].append(pa.question_id)
        elif pa.need_again is False and pa.question_id in practice_state["need_again"]:
            practice_state["need_again"].remove(pa.question_id)

    if body.practice_items:
        for item in body.practice_items:
            idx_str = str(item.index)
            if item.kind == "mcq":
                if item.index >= len(mcq_list):
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="MCQ index out of range")
                if item.answer not in mcq_list[item.index].get("options", []):
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid MCQ option")
                practice_state["mcq"][idx_str] = item.answer
                qid = _item_id("mcq", mcq_list[item.index], item.index)
                practice_state["answers"][qid] = {
                    "answer": item.answer,
                    "correct": item.answer == mcq_list[item.index].get("answer"),
                    "attempts": int(practice_state["answers"].get(qid, {}).get("attempts", 0)) + 1,
                }
            elif item.kind == "fill":
                if item.index >= len(fill_list):
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Fill index out of range")
                existing_fill = practice_state["fill"].get(idx_str, {})
                kept_checked = bool(item.checked) or (
                    bool(existing_fill.get("checked")) and existing_fill.get("text") == item.answer
                )
                practice_state["fill"][idx_str] = {"text": item.answer, "checked": kept_checked}
                if kept_checked:
                    qid = _item_id("fill", fill_list[item.index], item.index)
                    accepted = [fill_list[item.index].get("answer", "")] + list(fill_list[item.index].get("accepted") or [])
                    ok = any(a.strip().lower() == item.answer.strip().lower() for a in accepted if a)
                    practice_state["answers"][qid] = {
                        "answer": item.answer,
                        "correct": ok,
                        "attempts": int(practice_state["answers"].get(qid, {}).get("attempts", 0)) + 1,
                    }
            elif item.kind == "stmt":
                if item.index >= len(stmt_list):
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Statement index out of range")
                if item.answer not in stmt_list[item.index].get("options", []):
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid statement option")
                practice_state["stmt"][idx_str] = item.answer
                qid = _item_id("stmt", stmt_list[item.index], item.index)
                practice_state["answers"][qid] = {
                    "answer": item.answer,
                    "correct": item.answer == stmt_list[item.index].get("answer"),
                    "attempts": int(practice_state["answers"].get(qid, {}).get("attempts", 0)) + 1,
                }
            elif item.kind == "match":
                if item.index >= len(match_list):
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Match index out of range")
                practice_state["match"][idx_str] = item.answer

    if body.match_checked is not None:
        practice_state["match_checked"] = bool(body.match_checked)
        if body.match_checked:
            for i, mitem in enumerate(match_list):
                chosen = practice_state["match"].get(str(i), "")
                if chosen:
                    qid = _item_id("match", mitem, i)
                    practice_state["answers"][qid] = {
                        "answer": chosen,
                        "correct": chosen == mitem.get("right"),
                        "attempts": int(practice_state["answers"].get(qid, {}).get("attempts", 0)) + 1,
                    }

    written_state = _parse_written_state(progress.written_state, lesson_data)
    written_list = lesson_data.get("written", [])
    written_by_id = {_item_id("written", w, i): w for i, w in enumerate(written_list)}

    if body.written_progress is not None:
        wp = body.written_progress
        if wp.question_id not in written_by_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Written question ID not found")
        wobj = written_by_id[wp.question_id]
        entry = written_state.get(
            wp.question_id,
            {
                "revealed_points": [],
                "arranged": False,
                "trick_shown": False,
                "status": None,
                "completed": False,
                "draft": "",
                "revealed": False,
            },
        )
        if wp.revealed_point_id is not None:
            valid_pids = {
                pt["id"] for pt in wobj.get("points", []) if isinstance(pt, dict) and pt.get("id")
            }
            if valid_pids and wp.revealed_point_id not in valid_pids:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Point ID not found in question")
            if wp.revealed_point_id not in entry["revealed_points"]:
                entry["revealed_points"].append(wp.revealed_point_id)
        if wp.arranged is True:
            entry["arranged"] = True
        if wp.trick_shown is True:
            entry["trick_shown"] = True
        if wp.status is not None:
            entry["status"] = wp.status
            if wp.status == "got_it":
                entry["completed"] = True
        written_state[wp.question_id] = entry

    if body.written_item is not None:
        if body.written_item.index >= len(written_list):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Written question index out of range")
        qid = _item_id("written", written_list[body.written_item.index], body.written_item.index)
        entry = written_state.get(
            qid,
            {
                "revealed_points": [],
                "arranged": False,
                "trick_shown": False,
                "status": None,
                "completed": False,
                "draft": "",
                "revealed": False,
            },
        )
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
            entry["status"] = "got_it"
        elif body.written_item.completed is False:
            entry["completed"] = False
        written_state[qid] = entry

    two_mark_state = _parse_two_mark_state(getattr(progress, "two_mark_state", None))
    if body.two_mark_action is not None:
        tm = body.two_mark_action
        if tm.question_id not in written_by_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Written question ID not found")
        if tm.mode == "flashcard":
            if tm.question_id not in two_mark_state["flashcards_known"]:
                two_mark_state["flashcards_known"].append(tm.question_id)
        else:
            prior = int(two_mark_state["bowl_attempts"].get(tm.question_id, 0))
            two_mark_state["bowl_attempts"][tm.question_id] = prior + 1
            points_delta += award_points(points_awarded, f"2m-bowl:{tm.question_id}", tm.is_correct, prior)
            record_daily_item(db, current_user.id, lesson_row.id, "question", f"2m:{tm.question_id}", tm.is_correct)
            if tm.is_correct:
                if tm.question_id not in two_mark_state["bowl_solved"]:
                    two_mark_state["bowl_solved"].append(tm.question_id)
                entry = written_state.get(
                    tm.question_id,
                    {"revealed_points": [], "arranged": False, "trick_shown": False, "status": None, "completed": False, "draft": "", "revealed": False},
                )
                entry["completed"] = True
                entry["status"] = "got_it"
                written_state[tm.question_id] = entry

    five_mark_state = _parse_five_mark_state(getattr(progress, "five_mark_state", None))
    if body.five_mark_action is not None:
        fm = body.five_mark_action
        if fm.question_id not in written_by_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Written question ID not found")
        if fm.step == "studied":
            if fm.question_id not in five_mark_state["studied_ids"]:
                five_mark_state["studied_ids"].append(fm.question_id)
        else:
            attempt_key = f"{fm.question_id}:{fm.step}"
            prior = int(five_mark_state["attempts"].get(attempt_key, 0))
            five_mark_state["attempts"][attempt_key] = prior + 1
            points_delta += award_points(points_awarded, f"5m:{attempt_key}", fm.is_correct, prior)
            record_daily_item(db, current_user.id, lesson_row.id, "question", f"5m:{attempt_key}", fm.is_correct)
            if fm.is_correct:
                target_list = five_mark_state[f"{fm.step}_done"]
                if fm.question_id not in target_list:
                    target_list.append(fm.question_id)
                if (
                    fm.question_id in five_mark_state["match_done"]
                    and fm.question_id in five_mark_state["choose_done"]
                    and fm.question_id in five_mark_state["arrange_done"]
                ):
                    entry = written_state.get(
                        fm.question_id,
                        {"revealed_points": [], "arranged": False, "trick_shown": False, "status": None, "completed": False, "draft": "", "revealed": False},
                    )
                    entry["arranged"] = True
                    entry["trick_shown"] = True
                    entry["completed"] = True
                    entry["status"] = "got_it"
                    written_state[fm.question_id] = entry

    remember_state = _parse_remember_state(progress.remember_state)
    timeline_list = lesson_data.get("timeline", [])
    valid_tl_ids = {_item_id("tl", t, i) for i, t in enumerate(timeline_list)}
    if body.timeline_explored_id is not None:
        if body.timeline_explored_id not in valid_tl_ids:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Timeline ID not found")
        if body.timeline_explored_id not in remember_state["timeline_explored"]:
            remember_state["timeline_explored"].append(body.timeline_explored_id)
    if body.timeline_match_done is not None:
        prior = int(remember_state["timeline_attempts"].get("match", 0))
        remember_state["timeline_attempts"]["match"] = prior + 1
        ok = body.timeline_match_correct if body.timeline_match_correct is not None else bool(body.timeline_match_done)
        points_delta += award_points(points_awarded, "tl:match", ok, prior)
        record_daily_item(db, current_user.id, lesson_row.id, "question", "tl:match", ok)
        if body.timeline_match_done and ok:
            remember_state["timeline_match_done"] = True
    if body.timeline_order_done is not None:
        prior = int(remember_state["timeline_attempts"].get("order", 0))
        remember_state["timeline_attempts"]["order"] = prior + 1
        ok = body.timeline_order_correct if body.timeline_order_correct is not None else bool(body.timeline_order_done)
        points_delta += award_points(points_awarded, "tl:order", ok, prior)
        record_daily_item(db, current_user.id, lesson_row.id, "question", "tl:order", ok)
        if body.timeline_order_done and ok:
            remember_state["timeline_order_done"] = True

    map_state = _parse_map_state(progress.map_state)
    map_locations = (lesson_data.get("map") or {}).get("locations", []) if isinstance(lesson_data.get("map"), dict) else []
    valid_map_ids = {_item_id("map", loc, i) for i, loc in enumerate(map_locations)}
    if body.map_check is not None:
        if body.map_check.location_id not in valid_map_ids:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Map location ID not found")
        prior_map_attempts = int(map_state["attempts"].get(body.map_check.location_id, 0))
        map_state["attempts"][body.map_check.location_id] = prior_map_attempts + 1
        map_ok = body.map_check.tapped_id == body.map_check.location_id
        points_delta += award_points(points_awarded, f"lmap:{body.map_check.location_id}", map_ok, prior_map_attempts)
        record_daily_item(db, current_user.id, lesson_row.id, "question", f"lmap:{body.map_check.location_id}", map_ok)

        if body.map_check.location_id not in map_state["checked_ids"]:
            map_state["checked_ids"].append(body.map_check.location_id)
        if map_ok and body.map_check.location_id not in map_state["correct_ids"]:
            map_state["correct_ids"].append(body.map_check.location_id)
        if valid_map_ids and valid_map_ids.issubset(set(map_state["checked_ids"])):
            map_state["completed"] = True

    if body.need_again_update is not None:
        nu = body.need_again_update
        if nu.item_id in written_by_id:
            entry = written_state.get(
                nu.item_id,
                {
                    "revealed_points": [],
                    "arranged": False,
                    "trick_shown": False,
                    "status": None,
                    "completed": False,
                    "draft": "",
                    "revealed": False,
                },
            )
            if nu.need_again:
                entry["status"] = "need_again"
            else:
                entry["status"] = "got_it"
                entry["completed"] = True
            written_state[nu.item_id] = entry
        else:
            if nu.need_again and nu.item_id not in practice_state["need_again"]:
                practice_state["need_again"].append(nu.item_id)
            elif not nu.need_again and nu.item_id in practice_state["need_again"]:
                practice_state["need_again"].remove(nu.item_id)

    learn_pct, remember_pct, practice_pct, write_pct, total_pct, _, _ = _compute_metrics(
        lesson_data,
        done_section_ids,
        done_flashcard_ids,
        practice_state,
        written_state,
        remember_state,
        map_state,
    )

    if points_delta > 0:
        current_user.points = int(current_user.points or 0) + points_delta

    progress.completed_sections = json.dumps(done_section_ids)
    progress.completed_flashcards = json.dumps(done_flashcard_ids)
    progress.practice_state = json.dumps(practice_state)
    progress.written_state = json.dumps(written_state)
    progress.two_mark_state = json.dumps(two_mark_state)
    progress.five_mark_state = json.dumps(five_mark_state)
    progress.remember_state = json.dumps(remember_state)
    progress.map_state = json.dumps(map_state)
    progress.points_awarded = json.dumps(points_awarded)
    progress.learn_pct = learn_pct
    progress.remember_pct = remember_pct
    progress.practice_pct = practice_pct
    progress.write_pct = write_pct
    progress.total_pct = total_pct

    db.commit()
    db.refresh(progress)
    db.refresh(current_user)
    invalidate_user_cache(current_user.id, slug)

    return LessonProgressOut(
        lesson_id=progress.lesson_id,
        **_serialize_progress_dict(
            lesson_data,
            progress,
            points_delta=points_delta,
            user_points=int(current_user.points or 0),
        ),
    )


@router.get("/home", response_model=HomeOut)
def get_home_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> HomeOut:
    cache_key = f"home:{current_user.id}"
    cached = cache_get_json(cache_key)
    if isinstance(cached, dict):
        return HomeOut(**cached)

    today = today_ist()
    subjects = db.scalars(
        select(Subject).options(selectinload(Subject.lessons)).order_by(Subject.display_order)
    ).all()
    progress_rows = db.scalars(
        select(LessonProgress)
        .options(selectinload(LessonProgress.lesson).selectinload(Lesson.subject))
        .where(LessonProgress.user_id == current_user.id)
        .order_by(LessonProgress.updated_at.desc())
    ).all()
    progress_map = {row.lesson_id: row for row in progress_rows}

    summary_rows = db.scalars(
        select(DailySummary)
        .where(DailySummary.user_id == current_user.id)
        .order_by(DailySummary.study_date.desc())
    ).all()
    by_date = {row.study_date: row for row in summary_rows}
    today_row = by_date.get(today)

    streak_days = 0
    cursor = today if (today_row and today_row.streak_qualified) else today - timedelta(days=1)
    while cursor in by_date and by_date[cursor].streak_qualified:
        streak_days += 1
        cursor -= timedelta(days=1)

    active_dates = sorted(
        row.study_date.isoformat()
        for row in summary_rows
        if row.streak_qualified and row.study_date.year == today.year and row.study_date.month == today.month
    )

    today_secs = today_row.sections_completed if today_row else 0
    today_qs = today_row.questions_answered if today_row else 0
    today_mins = today_row.minutes_spent if today_row else 0

    today_tasks = [
        HomeTaskOut(
            id="task-learn",
            title="Read 2 Learn sections",
            done=today_secs >= 2,
            progress_text=f"{min(today_secs, 2)}/2 sections",
        ),
        HomeTaskOut(
            id="task-questions",
            title="Answer 5 practice or map questions",
            done=today_qs >= 5,
            progress_text=f"{min(today_qs, 5)}/5 questions",
        ),
        HomeTaskOut(
            id="task-streak",
            title="Keep today's study streak active",
            done=bool(today_row and today_row.streak_qualified),
            progress_text="Done" if (today_row and today_row.streak_qualified) else "1 section or 3 questions",
        ),
    ]

    recently_studied: list[HomeRecentLessonOut] = []
    for row in progress_rows:
        lesson = row.lesson
        subj = lesson.subject
        data = _read_lesson_json(subj.slug, lesson.lesson_number)
        if not data:
            continue
        recently_studied.append(
            HomeRecentLessonOut(
                subject=subj.slug,
                subject_name=subj.name,
                lesson_number=lesson.lesson_number,
                title=lesson.title,
                total_pct=row.total_pct,
                stars=_compute_stars_for_row(data, row),
            )
        )
        if len(recently_studied) >= 4:
            break

    subject_list = [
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

    out = HomeOut(
        points=int(current_user.points or 0),
        streak_days=streak_days,
        active_dates=active_dates,
        today_minutes=today_mins,
        today_sections=today_secs,
        today_questions=today_qs,
        today_tasks=today_tasks,
        recently_studied=recently_studied,
        subjects=subject_list,
    )
    cache_set_json(cache_key, out.model_dump(), ttl_seconds=120)
    return out


_LOCAL_TEST_SESSIONS_LOCK = threading.Lock()
_LOCAL_TEST_SESSIONS: dict[str, tuple[float, dict]] = {}
_LOCAL_TEST_SESSIONS_MAX = 2000


def _clear_local_test_sessions() -> None:
    with _LOCAL_TEST_SESSIONS_LOCK:
        _LOCAL_TEST_SESSIONS.clear()


register_cache_reset_hook(_clear_local_test_sessions)


def _store_local_test_session(session_key: str, payload: dict, ttl_seconds: int = 7200) -> None:
    now = time.monotonic()
    with _LOCAL_TEST_SESSIONS_LOCK:
        if len(_LOCAL_TEST_SESSIONS) >= _LOCAL_TEST_SESSIONS_MAX and session_key not in _LOCAL_TEST_SESSIONS:
            expired = [k for k, (exp, _) in _LOCAL_TEST_SESSIONS.items() if exp <= now]
            for k in expired:
                _LOCAL_TEST_SESSIONS.pop(k, None)
            if len(_LOCAL_TEST_SESSIONS) >= _LOCAL_TEST_SESSIONS_MAX:
                oldest = next(iter(_LOCAL_TEST_SESSIONS), None)
                if oldest is not None:
                    _LOCAL_TEST_SESSIONS.pop(oldest, None)
        _LOCAL_TEST_SESSIONS[session_key] = (now + ttl_seconds, payload)


def _get_local_test_session(session_key: str) -> dict | None:
    now = time.monotonic()
    with _LOCAL_TEST_SESSIONS_LOCK:
        entry = _LOCAL_TEST_SESSIONS.get(session_key)
        if entry is None:
            return None
        expires_at, payload = entry
        if expires_at <= now:
            _LOCAL_TEST_SESSIONS.pop(session_key, None)
            return None
        return payload


def _build_full_lesson_pool(lesson_data: dict, slug: str, lesson_number: int) -> list[dict]:
    """Build complete question + answer pool for a lesson and cache in L1 RAM and Redis."""
    path = _lesson_json_path(slug, lesson_number)
    l1_key = f"l1:test:pool:{path}"
    cached_l1 = l1_get(l1_key)
    if cached_l1 is not _CACHE_MISS and isinstance(cached_l1, list) and cached_l1:
        return cached_l1

    cache_key = f"test:pool:{path}"
    cached = cache_get_json(cache_key)
    if isinstance(cached, list) and cached:
        l1_set(l1_key, cached, ttl_seconds=3600)
        return cached

    pool: list[dict] = []

    for i, item in enumerate(lesson_data.get("mcq", [])):
        if not item.get("q") or not item.get("answer"):
            continue
        qid = _item_id("mcq", item, i)
        pool.append({
            "id": f"{slug}:{lesson_number}:{qid}",
            "raw_id": qid,
            "kind": "mcq",
            "prompt": item["q"],
            "items": [],
            "options": list(item.get("options", [])),
            "answer": item["answer"],
            "explanation": item.get("explanation", ""),
            "page": int(item.get("page", 0)),
            "subject": slug,
            "lesson_number": lesson_number,
        })

    for i, item in enumerate(lesson_data.get("fill", [])):
        ans = item.get("answer")
        if not item.get("q") or not ans:
            continue
        opts = list(item.get("options") or [])
        if not opts:
            others = list(
                dict.fromkeys(
                    f["answer"]
                    for j, f in enumerate(lesson_data.get("fill", []))
                    if j != i and f.get("answer") and f["answer"] != ans
                )
            )
            opts = sorted([ans, *others[:3]])
        if len(opts) < 2:
            continue
        qid = _item_id("fill", item, i)
        pool.append({
            "id": f"{slug}:{lesson_number}:{qid}",
            "raw_id": qid,
            "kind": "fill",
            "prompt": item["q"],
            "items": [],
            "options": opts,
            "answer": ans,
            "accepted": [str(a) for a in (item.get("accepted") or []) if isinstance(a, str) and a.strip()],
            "explanation": item.get("explanation", ""),
            "page": int(item.get("page", 0)),
            "subject": slug,
            "lesson_number": lesson_number,
        })

    for i, item in enumerate(lesson_data.get("statements", [])):
        if not item.get("q") or not item.get("answer"):
            continue
        qid = _item_id("stmt", item, i)
        pool.append({
            "id": f"{slug}:{lesson_number}:{qid}",
            "raw_id": qid,
            "kind": "stmt",
            "prompt": item["q"],
            "items": list(item.get("items", [])),
            "options": list(item.get("options", [])),
            "answer": item["answer"],
            "explanation": item.get("explanation", ""),
            "page": int(item.get("page", 0)),
            "subject": slug,
            "lesson_number": lesson_number,
        })

    match_list = lesson_data.get("match", [])
    if len(match_list) >= 2:
        all_rights = list(dict.fromkeys(m["right"] for m in match_list if m.get("right")))
        for i, m in enumerate(match_list):
            if not m.get("left") or not m.get("right"):
                continue
            qid = _item_id("match", m, i)
            distractors = [r for r in all_rights if r != m["right"]][:3]
            opts = sorted([m["right"], *distractors])
            if len(opts) < 2:
                continue
            pool.append({
                "id": f"{slug}:{lesson_number}:{qid}",
                "raw_id": qid,
                "kind": "match",
                "prompt": f"Match: {m['left']}",
                "items": [],
                "options": opts,
                "answer": m["right"],
                "explanation": m.get("explanation", ""),
                "page": int(m.get("page", 0)),
                "subject": slug,
                "lesson_number": lesson_number,
            })

    tl_list = lesson_data.get("timeline", [])
    distinct_years: list[dict] = []
    seen_y: set[str] = set()
    for t in tl_list:
        yr = str(t.get("year", "")).strip()
        if yr and yr not in seen_y:
            seen_y.add(yr)
            distinct_years.append(t)
    if len(distinct_years) >= 4:
        all_yrs = [t["year"] for t in distinct_years]
        for i, t in enumerate(distinct_years):
            qid = _item_id("tl", t, i)
            distractors = [y for y in all_yrs if y != t["year"]][:3]
            opts = sorted([t["year"], *distractors])
            pool.append({
                "id": f"{slug}:{lesson_number}:{qid}",
                "raw_id": qid,
                "kind": "timeline",
                "prompt": f"Which year fits this event? \"{t['event']}\"",
                "items": [],
                "options": opts,
                "answer": t["year"],
                "explanation": f"{t['year']}: {t['event']}",
                "page": int(t.get("page", 0)),
                "subject": slug,
                "lesson_number": lesson_number,
            })

    cache_set_json(cache_key, pool, ttl_seconds=3600)
    l1_set(l1_key, pool, ttl_seconds=3600)
    return pool


@router.get("/test/options", response_model=TestOptionsOut)
def get_test_options(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TestOptionsOut:
    l1_key = f"l1:test:options:{CONTENT_ROOT}"
    cached_l1 = l1_get(l1_key)
    if cached_l1 is not _CACHE_MISS and isinstance(cached_l1, dict):
        return TestOptionsOut(**cached_l1)

    cache_key = f"test:options:{CONTENT_ROOT}"
    cached = cache_get_json(cache_key)
    if isinstance(cached, dict):
        l1_set(l1_key, cached, ttl_seconds=600)
        return TestOptionsOut(**cached)

    subjects = db.scalars(
        select(Subject).options(selectinload(Subject.lessons)).order_by(Subject.display_order)
    ).all()
    out_subjects: list[TestOptionSubjectOut] = []
    for subj in subjects:
        open_lessons: list[TestOptionLessonOut] = []
        for lesson in sorted(subj.lessons, key=lambda l: l.lesson_number):
            data = _read_lesson_json(subj.slug, lesson.lesson_number)
            if not data:
                continue
            pool = _build_full_lesson_pool(data, subj.slug, lesson.lesson_number)
            if not pool:
                continue
            kinds = sorted({q["kind"] for q in pool})
            open_lessons.append(
                TestOptionLessonOut(
                    lesson_number=lesson.lesson_number,
                    title=data.get("title", lesson.title),
                    question_count=len(pool),
                    kinds=kinds,
                )
            )
        if open_lessons:
            out_subjects.append(
                TestOptionSubjectOut(slug=subj.slug, name=subj.name, lessons=open_lessons)
            )

    res = TestOptionsOut(subjects=out_subjects)
    dumped = res.model_dump()
    cache_set_json(cache_key, dumped, ttl_seconds=600)
    l1_set(l1_key, dumped, ttl_seconds=600)
    return res


@router.post("/test/start", response_model=TestPaperOut)
def start_random_test(
    body: TestStartRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TestPaperOut:
    slug = body.subject.strip().lower()
    if slug != "all" and slug not in ALLOWED_SUBJECTS:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    target_subjects = ["history", "geography", "civics", "economics"] if slug == "all" else [slug]
    combined_pool: list[dict] = []

    dedup_nums = list(dict.fromkeys(n for n in body.lesson_numbers if isinstance(n, int) and n > 0))
    for s in target_subjects:
        nums = dedup_nums if (dedup_nums and slug != "all") else list(range(1, 15))
        for num in nums:
            data = _read_lesson_json(s, num)
            if not data:
                continue
            combined_pool.extend(_build_full_lesson_pool(data, s, num))

    if body.kinds:
        kind_set = {k.strip().lower() for k in body.kinds if k.strip()}
        if kind_set:
            combined_pool = [q for q in combined_pool if q["kind"] in kind_set]

    if not combined_pool:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No test questions found for selection")

    sample_count = min(body.count, len(combined_pool))
    picked = random.sample(combined_pool, sample_count)

    test_id = uuid4().hex
    questions_out: list[TestQuestionOut] = []
    session_answers: dict[str, dict] = {}

    for q in picked:
        opts = list(q["options"])
        random.shuffle(opts)
        questions_out.append(
            TestQuestionOut(
                id=q["id"],
                kind=q["kind"],
                prompt=q["prompt"],
                items=list(q.get("items", [])),
                options=opts,
                page=int(q.get("page", 0)),
                correct_answer=q["answer"],
                accepted=list(q.get("accepted", [])),
                explanation=q.get("explanation", ""),
            )
        )
        session_answers[q["id"]] = {
            "prompt": q["prompt"],
            "answer": q["answer"],
            "accepted": list(q.get("accepted", [])),
            "explanation": q.get("explanation", ""),
            "subject": q["subject"],
            "lesson_number": q["lesson_number"],
            "raw_id": q["raw_id"],
        }

    session_payload = {"answers": session_answers, "order": [q.id for q in questions_out]}
    session_key = f"test:session:{current_user.id}:{test_id}"
    cache_set_json(session_key, session_payload, ttl_seconds=7200)
    _store_local_test_session(session_key, session_payload, ttl_seconds=7200)

    title_label = "All Subjects" if slug == "all" else slug.title()
    lesson_num_display = dedup_nums[0] if (slug != "all" and len(dedup_nums) == 1) else 0
    return TestPaperOut(
        test_id=test_id,
        subject=slug,
        lesson_number=lesson_num_display,
        lesson_title=f"{title_label} Random Practice Test ({sample_count} questions)",
        questions=questions_out,
    )


@router.post("/test/submit", response_model=TestSubmitResultOut)
def submit_random_test(
    body: TestSubmitRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_mutable_user),
) -> TestSubmitResultOut:
    if not body.test_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="test_id is required")

    session_key = f"test:session:{current_user.id}:{body.test_id}"
    session_data = cache_get_json(session_key)
    if not isinstance(session_data, dict):
        session_data = _get_local_test_session(session_key)
    if not isinstance(session_data, dict):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Test session expired or not found")

    answers_lookup: dict = session_data.get("answers", {})
    order_ids: list[str] = session_data.get("order") or list(answers_lookup.keys())
    chosen_map = {a.id: a.answer for a in body.answers}

    # Cache LessonProgress rows per (subject, lesson_number) during grading
    progress_cache: dict[tuple[str, int], LessonProgress] = {}
    lesson_id_cache: dict[tuple[str, int], int] = {}
    parsed_pa: dict[tuple[str, int], dict[str, int]] = {}
    parsed_fms: dict[tuple[str, int], dict] = {}
    daily_items: list[tuple[int | None, str, str, bool]] = []

    results: list[TestQuestionResultOut] = []
    score = 0
    total_delta = 0
    touched_subjects: set[str] = set()

    for qid in order_ids:
        meta = answers_lookup.get(qid)
        if not meta:
            continue
        subj = str(meta["subject"])
        lnum = int(meta["lesson_number"])
        touched_subjects.add(subj)
        key = (subj, lnum)
        if key not in progress_cache:
            lesson_row = db.scalar(
                select(Lesson)
                .join(Subject)
                .where(Subject.slug == subj, Lesson.lesson_number == lnum)
            )
            if lesson_row is not None:
                lesson_id_cache[key] = lesson_row.id
                prog = db.scalar(
                    select(LessonProgress).where(
                        LessonProgress.user_id == current_user.id,
                        LessonProgress.lesson_id == lesson_row.id,
                    )
                )
                if prog is None:
                    prog = LessonProgress(
                        user_id=current_user.id,
                        lesson_id=lesson_row.id,
                        completed_sections="[]",
                        completed_flashcards="[]",
                        practice_state="{}",
                        written_state="{}",
                        remember_state="{}",
                        map_state="{}",
                        points_awarded="{}",
                        one_mark_studied=False,
                        two_mark_state="{}",
                        five_mark_state="{}",
                    )
                    db.add(prog)
                progress_cache[key] = prog
                parsed_pa[key] = _parse_points_awarded(prog.points_awarded)
                parsed_fms[key] = _parse_five_mark_state(prog.five_mark_state)

        chosen = chosen_map.get(qid, "")
        correct_ans = str(meta["answer"])
        accepted_list = [correct_ans, *(str(a) for a in (meta.get("accepted") or []) if a)]
        norm_chosen = chosen.strip().lower()
        is_ok = (chosen == correct_ans) or (
            bool(norm_chosen) and any(a.strip().lower() == norm_chosen for a in accepted_list if a)
        )
        if is_ok:
            score += 1

        pts = 0
        prog_row = progress_cache.get(key)
        if prog_row is not None and chosen != "":
            pa = parsed_pa[key]
            fms = parsed_fms[key]
            tkey = f"test:{meta['raw_id']}"
            prior = int(fms["attempts"].get(tkey, 0))
            fms["attempts"][tkey] = prior + 1
            pts = award_points(pa, tkey, is_ok, prior)
            daily_items.append((lesson_id_cache.get(key), "question", tkey, is_ok))

        total_delta += pts
        results.append(
            TestQuestionResultOut(
                id=qid,
                prompt=str(meta["prompt"]),
                chosen=chosen,
                correct_answer=correct_ans,
                is_correct=is_ok,
                explanation=str(meta.get("explanation", "")),
                points_earned=pts,
            )
        )

    for key, prog_row in progress_cache.items():
        prog_row.points_awarded = json.dumps(parsed_pa[key])
        prog_row.five_mark_state = json.dumps(parsed_fms[key])

    record_daily_items(db, current_user.id, daily_items)

    if total_delta > 0:
        current_user.points = int(current_user.points or 0) + total_delta

    db.commit()
    db.refresh(current_user)
    for subj in touched_subjects:
        invalidate_user_cache(current_user.id, subj)

    total = len(results)
    return TestSubmitResultOut(
        score=score,
        total=total,
        pct=round((score / total) * 100) if total > 0 else 0,
        points_delta=total_delta,
        user_points=int(current_user.points or 0),
        results=results,
    )


def _build_mixed_test(lesson_data: dict) -> tuple[list[TestQuestionOut], dict[str, tuple[str, str]]]:
    questions: list[TestQuestionOut] = []
    answer_key: dict[str, tuple[str, str]] = {}

    for i, item in enumerate(lesson_data.get("mcq", [])[:6]):
        qid = _item_id("mcq", item, i)
        questions.append(
            TestQuestionOut(
                id=qid,
                kind="mcq",
                prompt=item["q"],
                options=list(item.get("options", [])),
                page=int(item.get("page", 0)),
            )
        )
        answer_key[qid] = (item["answer"], item.get("explanation", ""))

    for i, item in enumerate(lesson_data.get("fill", [])[:5]):
        opts = list(item.get("options") or [])
        if not opts:
            continue
        qid = _item_id("fill", item, i)
        questions.append(
            TestQuestionOut(
                id=qid,
                kind="fill",
                prompt=item["q"],
                options=opts,
                page=int(item.get("page", 0)),
            )
        )
        answer_key[qid] = (item["answer"], item.get("explanation", ""))

    for i, item in enumerate(lesson_data.get("statements", [])[:2]):
        qid = _item_id("stmt", item, i)
        questions.append(
            TestQuestionOut(
                id=qid,
                kind="stmt",
                prompt=item["q"],
                items=list(item.get("items", [])),
                options=list(item.get("options", [])),
                page=int(item.get("page", 0)),
            )
        )
        answer_key[qid] = (item["answer"], item.get("explanation", ""))

    match_list = lesson_data.get("match", [])
    if len(match_list) >= 3:
        all_rights = [m["right"] for m in match_list]
        for i, m in enumerate(match_list[:4]):
            qid = _item_id("match", m, i)
            opts = [m["right"]] + [r for r in all_rights if r != m["right"]][:3]
            questions.append(
                TestQuestionOut(
                    id=qid,
                    kind="match",
                    prompt=f"Match: {m['left']}",
                    options=sorted(opts),
                    page=int(m.get("page", 0)),
                )
            )
            answer_key[qid] = (m["right"], m.get("explanation", ""))

    tl_list = lesson_data.get("timeline", [])
    distinct_years: list[dict] = []
    seen_y: set[str] = set()
    for t in tl_list:
        yr = str(t.get("year", "")).strip()
        if yr and yr not in seen_y:
            seen_y.add(yr)
            distinct_years.append(t)
    if len(distinct_years) >= 4:
        all_yrs = [t["year"] for t in distinct_years[:8]]
        for i, t in enumerate(distinct_years[:3]):
            qid = _item_id("tl", t, i)
            opts = [t["year"]] + [y for y in all_yrs if y != t["year"]][:3]
            questions.append(
                TestQuestionOut(
                    id=qid,
                    kind="timeline",
                    prompt=f"Which year fits this event? \"{t['event']}\"",
                    options=sorted(opts),
                    page=int(t.get("page", 0)),
                )
            )
            answer_key[qid] = (t["year"], f"{t['year']}: {t['event']}")

    return questions, answer_key


@router.get("/test/{subject_slug}/{lesson_number}", response_model=TestPaperOut)
def get_lesson_test(
    subject_slug: str,
    lesson_number: int,
    current_user: User = Depends(get_current_user),
) -> TestPaperOut:
    slug = subject_slug.strip().lower()
    data = _require_lesson_data(slug, lesson_number)
    questions, _ = _build_mixed_test(data)
    return TestPaperOut(
        subject=slug,
        lesson_number=lesson_number,
        lesson_title=data.get("title", f"Lesson {lesson_number}"),
        questions=questions,
    )


@router.post("/test/{subject_slug}/{lesson_number}/submit", response_model=TestSubmitResultOut)
def submit_lesson_test(
    subject_slug: str,
    lesson_number: int,
    body: TestSubmitRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_mutable_user),
) -> TestSubmitResultOut:
    slug = subject_slug.strip().lower()
    path = _lesson_json_path(slug, lesson_number)
    l1_ans_key = f"l1:test:answers:{path}"
    ans_cache_key = f"test:answers:{path}"
    cached_l1_ans = l1_get(l1_ans_key)
    cached_ans = (
        cached_l1_ans
        if cached_l1_ans is not _CACHE_MISS
        else cache_get_json(ans_cache_key)
    )
    if isinstance(cached_ans, dict) and "questions" in cached_ans and "answer_key" in cached_ans:
        questions = [TestQuestionOut(**q) for q in cached_ans["questions"]]
        answer_key = {k: tuple(v) for k, v in cached_ans["answer_key"].items()}
        if cached_l1_ans is _CACHE_MISS:
            l1_set(l1_ans_key, cached_ans, ttl_seconds=3600)
    else:
        data = _require_lesson_data(slug, lesson_number)
        questions, answer_key = _build_mixed_test(data)
        ans_payload = {
            "questions": [q.model_dump() for q in questions],
            "answer_key": {k: list(v) for k, v in answer_key.items()},
        }
        cache_set_json(ans_cache_key, ans_payload, ttl_seconds=3600)
        l1_set(l1_ans_key, ans_payload, ttl_seconds=3600)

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
        progress = LessonProgress(
            user_id=current_user.id,
            lesson_id=lesson_row.id,
            completed_sections="[]",
            completed_flashcards="[]",
            practice_state="{}",
            written_state="{}",
            remember_state="{}",
            map_state="{}",
            points_awarded="{}",
            one_mark_studied=False,
            two_mark_state="{}",
            five_mark_state="{}",
        )
        db.add(progress)

    points_awarded = _parse_points_awarded(getattr(progress, "points_awarded", None))
    five_mark_state = _parse_five_mark_state(getattr(progress, "five_mark_state", None))
    test_attempts: dict = five_mark_state["attempts"]
    chosen_map = {a.id: a.answer for a in body.answers}

    results: list[TestQuestionResultOut] = []
    daily_items: list[tuple[int | None, str, str, bool]] = []
    score = 0
    total_delta = 0

    for q in questions:
        correct_ans, expl = answer_key[q.id]
        chosen = chosen_map.get(q.id, "")
        is_ok = chosen == correct_ans
        if is_ok:
            score += 1
        pts = 0
        if chosen != "":
            tkey = f"test:{q.id}"
            prior = int(test_attempts.get(tkey, 0))
            test_attempts[tkey] = prior + 1
            pts = award_points(points_awarded, tkey, is_ok, prior)
            total_delta += pts
            daily_items.append((lesson_row.id, "question", tkey, is_ok))
        results.append(
            TestQuestionResultOut(
                id=q.id,
                prompt=q.prompt,
                chosen=chosen,
                correct_answer=correct_ans,
                is_correct=is_ok,
                explanation=expl,
                points_earned=pts,
            )
        )

    record_daily_items(db, current_user.id, daily_items)

    if total_delta > 0:
        current_user.points = int(current_user.points or 0) + total_delta

    progress.points_awarded = json.dumps(points_awarded)
    progress.five_mark_state = json.dumps(five_mark_state)
    db.commit()
    db.refresh(current_user)
    invalidate_user_cache(current_user.id, slug)

    total = len(questions)
    return TestSubmitResultOut(
        score=score,
        total=total,
        pct=round((score / total) * 100) if total > 0 else 0,
        points_delta=total_delta,
        user_points=int(current_user.points or 0),
        results=results,
    )
