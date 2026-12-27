from datetime import date, datetime, timedelta
import json
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models.curriculum import Lesson, LessonProgress, Subject
from app.models.tracking import ActivityLog, DailySummary
from app.models.user import User
from app.routers.curriculum import ALLOWED_SUBJECTS, _lesson_json_path, _read_lesson_json
from app.schemas.admin import (
    AdminBlockStudentRequest,
    AdminDashboardOut,
    AdminHardestLessonOut,
    AdminLessonListItem,
    AdminLessonUpdateRequest,
    AdminStudentDayOut,
    AdminStudentDetailOut,
    AdminStudentLessonProgressOut,
    AdminStudentSummaryOut,
    AdminVerifyRequest,
)
from app.security import require_admin


router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
)

IST = ZoneInfo("Asia/Kolkata")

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


def _today_ist() -> date:
    return datetime.now(IST).date()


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


def _compute_student_summary(
    student: User,
    total_lesson_count: int,
    progress_rows: list[LessonProgress],
    summary_rows: list[DailySummary],
    today: date,
) -> AdminStudentSummaryOut:
    total_pct_sum = sum(p.total_pct for p in progress_rows)
    overall_completion = round(total_pct_sum / max(1, total_lesson_count))
    lessons_started = sum(1 for p in progress_rows if p.total_pct > 0)

    by_date = {row.study_date: row for row in summary_rows}
    today_row = by_date.get(today)

    streak_days = 0
    cursor = today if (today_row and today_row.streak_qualified) else today - timedelta(days=1)
    while cursor in by_date and by_date[cursor].streak_qualified:
        streak_days += 1
        cursor -= timedelta(days=1)

    active_rows = [
        row
        for row in summary_rows
        if row.minutes_spent > 0 or row.sections_completed > 0 or row.questions_answered > 0
    ]
    last_active_date = max((r.study_date for r in active_rows), default=None)

    created_ist = (
        student.created_at.astimezone(IST).date()
        if student.created_at.tzinfo
        else student.created_at.date()
    )
    if last_active_date is None:
        inactive_3_plus = (today - created_ist).days >= 3
    else:
        inactive_3_plus = (today - last_active_date).days >= 3

    total_minutes = sum(r.minutes_spent for r in summary_rows)
    total_questions = sum(r.questions_answered for r in summary_rows)
    total_correct = sum(r.questions_correct for r in summary_rows)
    overall_score = round((total_correct / total_questions) * 100) if total_questions > 0 else None

    t_questions = today_row.questions_answered if today_row else 0
    t_correct = today_row.questions_correct if today_row else 0
    today_score = round((t_correct / t_questions) * 100) if t_questions > 0 else None

    return AdminStudentSummaryOut(
        id=student.id,
        name=student.name,
        email=student.email,
        school=student.school,
        is_blocked=student.is_blocked,
        onboarding_completed=student.onboarding_completed,
        overall_completion_pct=overall_completion,
        lessons_started=lessons_started,
        today_minutes=today_row.minutes_spent if today_row else 0,
        today_sections=today_row.sections_completed if today_row else 0,
        today_questions=t_questions,
        today_score_pct=today_score,
        total_minutes=total_minutes,
        total_questions=total_questions,
        overall_score_pct=overall_score,
        streak_days=streak_days,
        last_active_date=last_active_date.isoformat() if last_active_date else None,
        inactive_3_plus_days=inactive_3_plus,
        created_at=student.created_at.isoformat(),
    )


@router.get("/dashboard", response_model=AdminDashboardOut)
def get_admin_dashboard(db: Session = Depends(get_db)) -> AdminDashboardOut:
    today = _today_ist()
    students = db.scalars(select(User).where(User.role != "admin")).all()
    all_lessons = db.scalars(
        select(Lesson).options(selectinload(Lesson.subject)).order_by(Lesson.id)
    ).all()
    total_lesson_count = len(all_lessons)

    all_progress = db.scalars(select(LessonProgress)).all()
    all_summaries = db.scalars(select(DailySummary)).all()
    all_question_logs = db.scalars(
        select(ActivityLog).where(ActivityLog.kind == "question")
    ).all()

    student_ids = {s.id for s in students}
    progress_by_user: dict[int, list[LessonProgress]] = {}
    for row in all_progress:
        if row.user_id in student_ids:
            progress_by_user.setdefault(row.user_id, []).append(row)

    summary_by_user: dict[int, list[DailySummary]] = {}
    for row in all_summaries:
        if row.user_id in student_ids:
            summary_by_user.setdefault(row.user_id, []).append(row)

    student_summaries = [
        _compute_student_summary(
            s,
            total_lesson_count,
            progress_by_user.get(s.id, []),
            summary_by_user.get(s.id, []),
            today,
        )
        for s in students
    ]

    active_today = sum(
        1
        for s in student_summaries
        if s.today_minutes > 0 or s.today_sections > 0 or s.today_questions > 0
    )
    avg_completion = (
        round(sum(s.overall_completion_pct for s in student_summaries) / len(student_summaries))
        if student_summaries
        else 0
    )
    inactive_count = sum(1 for s in student_summaries if s.inactive_3_plus_days)

    verified_lessons = 0
    lessons_with_content = 0
    for lesson in all_lessons:
        data = _read_lesson_json(lesson.subject.slug, lesson.lesson_number)
        if data is not None:
            lessons_with_content += 1
            if data.get("verified", False):
                verified_lessons += 1

    # Hardest lessons based on student accuracy and completion
    prog_by_lesson: dict[int, list[int]] = {}
    for p in all_progress:
        if p.user_id in student_ids:
            prog_by_lesson.setdefault(p.lesson_id, []).append(p.total_pct)

    q_by_lesson: dict[int, list[int]] = {}
    for log in all_question_logs:
        if log.user_id in student_ids and log.lesson_id is not None:
            acc = q_by_lesson.setdefault(log.lesson_id, [0, 0])
            acc[0] += log.amount
            acc[1] += log.correct_count

    hardest: list[AdminHardestLessonOut] = []
    for lesson in all_lessons:
        if lesson.id not in prog_by_lesson and lesson.id not in q_by_lesson:
            continue
        pct_list = prog_by_lesson.get(lesson.id, [])
        avg_pct = round(sum(pct_list) / len(pct_list)) if pct_list else 0
        q_ans, q_corr = q_by_lesson.get(lesson.id, [0, 0])
        acc_pct = round((q_corr / q_ans) * 100) if q_ans > 0 else None
        hardest.append(
            AdminHardestLessonOut(
                subject=lesson.subject.slug,
                lesson_number=lesson.lesson_number,
                title=lesson.title,
                avg_completion_pct=avg_pct,
                accuracy_pct=acc_pct,
                questions_answered=q_ans,
            )
        )

    hardest.sort(key=lambda item: (item.accuracy_pct if item.accuracy_pct is not None else 101, item.avg_completion_pct))

    return AdminDashboardOut(
        total_students=len(students),
        active_today=active_today,
        average_completion_pct=avg_completion,
        verified_lessons=verified_lessons,
        total_lessons_with_content=lessons_with_content,
        inactive_3_plus_count=inactive_count,
        hardest_lessons=hardest[:5],
    )


@router.get("/students", response_model=list[AdminStudentSummaryOut])
def list_admin_students(db: Session = Depends(get_db)) -> list[AdminStudentSummaryOut]:
    today = _today_ist()
    students = db.scalars(
        select(User).where(User.role != "admin").order_by(User.created_at.desc())
    ).all()
    total_lesson_count = len(db.scalars(select(Lesson.id)).all())

    all_progress = db.scalars(select(LessonProgress)).all()
    all_summaries = db.scalars(select(DailySummary)).all()

    progress_by_user: dict[int, list[LessonProgress]] = {}
    for row in all_progress:
        progress_by_user.setdefault(row.user_id, []).append(row)

    summary_by_user: dict[int, list[DailySummary]] = {}
    for row in all_summaries:
        summary_by_user.setdefault(row.user_id, []).append(row)

    return [
        _compute_student_summary(
            student,
            total_lesson_count,
            progress_by_user.get(student.id, []),
            summary_by_user.get(student.id, []),
            today,
        )
        for student in students
    ]


@router.get("/students/{user_id}", response_model=AdminStudentDetailOut)
def get_admin_student_detail(user_id: int, db: Session = Depends(get_db)) -> AdminStudentDetailOut:
    student = db.scalar(select(User).where(User.id == user_id, User.role != "admin"))
    if student is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")

    today = _today_ist()
    lessons = db.scalars(
        select(Lesson)
        .join(Subject)
        .options(selectinload(Lesson.subject))
        .order_by(Subject.display_order, Lesson.lesson_number)
    ).all()
    progress_rows = db.scalars(
        select(LessonProgress).where(LessonProgress.user_id == student.id)
    ).all()
    summary_rows = db.scalars(
        select(DailySummary)
        .where(DailySummary.user_id == student.id)
        .order_by(DailySummary.study_date.desc())
    ).all()

    progress_by_lesson = {p.lesson_id: p for p in progress_rows}

    lesson_items = [
        AdminStudentLessonProgressOut(
            lesson_id=lesson.id,
            subject=lesson.subject.slug,
            subject_name=lesson.subject.name,
            lesson_number=lesson.lesson_number,
            title=lesson.title,
            learn_pct=progress_by_lesson[lesson.id].learn_pct if lesson.id in progress_by_lesson else 0,
            remember_pct=progress_by_lesson[lesson.id].remember_pct if lesson.id in progress_by_lesson else 0,
            practice_pct=progress_by_lesson[lesson.id].practice_pct if lesson.id in progress_by_lesson else 0,
            write_pct=progress_by_lesson[lesson.id].write_pct if lesson.id in progress_by_lesson else 0,
            total_pct=progress_by_lesson[lesson.id].total_pct if lesson.id in progress_by_lesson else 0,
            updated_at=(
                progress_by_lesson[lesson.id].updated_at.isoformat()
                if lesson.id in progress_by_lesson
                else None
            ),
        )
        for lesson in lessons
    ]

    recent_days = [
        AdminStudentDayOut(
            study_date=row.study_date.isoformat(),
            minutes_spent=row.minutes_spent,
            sections_completed=row.sections_completed,
            questions_answered=row.questions_answered,
            questions_correct=row.questions_correct,
            score_pct=(
                round((row.questions_correct / row.questions_answered) * 100)
                if row.questions_answered > 0
                else None
            ),
            streak_qualified=row.streak_qualified,
        )
        for row in summary_rows[:14]
    ]

    return AdminStudentDetailOut(
        student=_compute_student_summary(
            student,
            len(lessons),
            progress_rows,
            summary_rows,
            today,
        ),
        lessons=lesson_items,
        recent_days=recent_days,
    )


@router.post("/students/{user_id}/block")
def toggle_block_student(
    user_id: int,
    body: AdminBlockStudentRequest,
    db: Session = Depends(get_db),
) -> dict:
    student = db.scalar(select(User).where(User.id == user_id))
    if student is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")
    if student.role == "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot block the admin account",
        )
    student.is_blocked = body.blocked
    db.commit()
    return {"id": student.id, "is_blocked": student.is_blocked}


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
