from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.cache import invalidate_user_cache
from app.database import get_db
from app.models.curriculum import Lesson, Subject
from app.models.tracking import ActivityLog, DailySummary
from app.models.user import User
from app.schemas.tracking import ActivityCreateRequest, DailySummaryOut
from app.security import get_current_user


router = APIRouter(prefix="/tracking", tags=["tracking"])

IST = ZoneInfo("Asia/Kolkata")


def _today_ist() -> date:
    return datetime.now(IST).date()


def _build_summary_out(db: Session, user_id: int, today: date) -> DailySummaryOut:
    rows = db.scalars(
        select(DailySummary)
        .where(DailySummary.user_id == user_id)
        .order_by(DailySummary.study_date.desc())
    ).all()

    by_date = {row.study_date: row for row in rows}
    today_row = by_date.get(today)

    # Streak counts consecutive qualified days up to today (or yesterday if today isn't qualified yet)
    streak_days = 0
    cursor = today if (today_row and today_row.streak_qualified) else today - timedelta(days=1)
    while cursor in by_date and by_date[cursor].streak_qualified:
        streak_days += 1
        cursor -= timedelta(days=1)

    active_dates = sorted(
        row.study_date.isoformat()
        for row in rows
        if row.streak_qualified
        and row.study_date.year == today.year
        and row.study_date.month == today.month
    )

    answered = today_row.questions_answered if today_row else 0
    correct = today_row.questions_correct if today_row else 0
    score_pct = round((correct / answered) * 100) if answered > 0 else None

    return DailySummaryOut(
        study_date=today,
        minutes_spent=today_row.minutes_spent if today_row else 0,
        sections_completed=today_row.sections_completed if today_row else 0,
        questions_answered=answered,
        questions_correct=correct,
        score_pct=score_pct,
        streak_qualified=today_row.streak_qualified if today_row else False,
        streak_days=streak_days,
        active_dates=active_dates,
    )


@router.get("/today", response_model=DailySummaryOut)
def get_today_tracking(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DailySummaryOut:
    return _build_summary_out(db, current_user.id, _today_ist())


@router.post("/activity", response_model=DailySummaryOut)
def record_activity(
    body: ActivityCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DailySummaryOut:
    today = _today_ist()
    lesson_id = None
    if body.subject and body.lesson_number:
        lesson_row = db.scalar(
            select(Lesson)
            .join(Subject)
            .where(
                Subject.slug == body.subject.strip().lower(),
                Lesson.lesson_number == body.lesson_number,
            )
        )
        if lesson_row is not None:
            lesson_id = lesson_row.id

    summary = db.scalar(
        select(DailySummary).where(
            DailySummary.user_id == current_user.id,
            DailySummary.study_date == today,
        )
    )
    if summary is None:
        summary = DailySummary(
            user_id=current_user.id,
            study_date=today,
            minutes_spent=0,
            sections_completed=0,
            questions_answered=0,
            questions_correct=0,
            streak_qualified=False,
        )
        db.add(summary)

    # Deduplicate per-item question/section activity within the same IST day
    if body.kind in ("question", "section") and (body.item_keys or body.item_key):
        keys = body.item_keys if body.item_keys else [body.item_key]  # type: ignore[list-item]
        correct_flags = (
            body.item_correct
            if body.item_correct and len(body.item_correct) == len(keys)
            else None
        )
        existing_keys = set(
            db.scalars(
                select(ActivityLog.item_key).where(
                    ActivityLog.user_id == current_user.id,
                    ActivityLog.lesson_id == lesson_id,
                    ActivityLog.kind == body.kind,
                    ActivityLog.activity_date == today,
                    ActivityLog.item_key.in_([k for k in keys if k]),
                )
            ).all()
        )
        new_count = 0
        new_correct = 0
        for idx, raw_key in enumerate(keys):
            if not raw_key or raw_key in existing_keys:
                continue
            existing_keys.add(raw_key)
            is_right = (
                bool(correct_flags[idx])
                if correct_flags is not None
                else (idx < body.correct_count)
            )
            db.add(
                ActivityLog(
                    user_id=current_user.id,
                    lesson_id=lesson_id,
                    kind=body.kind,
                    amount=1,
                    correct_count=1 if (body.kind == "question" and is_right) else 0,
                    item_key=raw_key,
                    activity_date=today,
                )
            )
            new_count += 1
            if body.kind == "question" and is_right:
                new_correct += 1

        if body.kind == "section":
            summary.sections_completed += new_count
        else:
            summary.questions_answered += new_count
            summary.questions_correct += new_correct
    else:
        correct = min(body.correct_count, body.amount) if body.kind == "question" else 0
        db.add(
            ActivityLog(
                user_id=current_user.id,
                lesson_id=lesson_id,
                kind=body.kind,
                amount=body.amount,
                correct_count=correct,
                item_key=body.item_key,
                activity_date=today,
            )
        )
        if body.kind == "minutes":
            summary.minutes_spent += body.amount
        elif body.kind == "section":
            summary.sections_completed += body.amount
        elif body.kind == "question":
            summary.questions_answered += body.amount
            summary.questions_correct += correct

    if summary.sections_completed >= 1 or summary.questions_answered >= 3 or summary.minutes_spent >= 5:
        summary.streak_qualified = True
    db.commit()
    invalidate_user_cache(current_user.id, body.subject.strip().lower() if body.subject else None)

    return _build_summary_out(db, current_user.id, today)
