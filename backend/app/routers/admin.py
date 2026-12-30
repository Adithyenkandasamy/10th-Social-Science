from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models.curriculum import Lesson, LessonProgress, Subject
from app.models.tracking import ActivityLog, DailySummary
from app.models.user import User
from app.routers.curriculum import _read_lesson_json
from app.schemas.admin import (
    AdminDashboardOut,
    AdminHardestLessonOut,
    AdminStudentDayOut,
    AdminStudentDetailOut,
    AdminStudentLessonProgressOut,
    AdminStudentSummaryOut,
)
from app.security import require_admin


router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
)

IST = ZoneInfo("Asia/Kolkata")


def _today_ist() -> date:
    return datetime.now(IST).date()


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
        onboarding_completed=student.onboarding_completed,
        points=int(getattr(student, "points", 0) or 0),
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

    available_lessons = sum(
        1
        for lesson in all_lessons
        if _read_lesson_json(lesson.subject.slug, lesson.lesson_number) is not None
    )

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

    hardest.sort(
        key=lambda item: (
            item.accuracy_pct if item.accuracy_pct is not None else 101,
            item.avg_completion_pct,
        )
    )

    return AdminDashboardOut(
        total_students=len(students),
        active_today=active_today,
        average_completion_pct=avg_completion,
        available_lessons=available_lessons,
        inactive_3_plus_count=inactive_count,
        hardest_lessons=hardest[:5],
    )


@router.get("/students", response_model=list[AdminStudentSummaryOut])
def list_admin_students(
    search: str | None = Query(default=None),
    inactive_only: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> list[AdminStudentSummaryOut]:
    today = _today_ist()
    students = db.scalars(
        select(User).where(User.role != "admin").order_by(User.created_at.desc())
    ).all()
    q = (search or "").strip().lower()
    if q:
        students = [
            s
            for s in students
            if q in (s.name or "").lower()
            or q in (s.email or "").lower()
            or q in (s.school or "").lower()
        ]

    total_lesson_count = int(db.scalar(select(func.count(Lesson.id))) or 0)

    all_progress = db.scalars(select(LessonProgress)).all()
    all_summaries = db.scalars(select(DailySummary)).all()

    progress_by_user: dict[int, list[LessonProgress]] = {}
    for row in all_progress:
        progress_by_user.setdefault(row.user_id, []).append(row)

    summary_by_user: dict[int, list[DailySummary]] = {}
    for row in all_summaries:
        summary_by_user.setdefault(row.user_id, []).append(row)

    summaries = [
        _compute_student_summary(
            student,
            total_lesson_count,
            progress_by_user.get(student.id, []),
            summary_by_user.get(student.id, []),
            today,
        )
        for student in students
    ]
    if inactive_only:
        summaries = [s for s in summaries if s.inactive_3_plus_days]
    return summaries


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
