from datetime import date, datetime
from zoneinfo import ZoneInfo
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.tracking import ActivityLog, DailySummary

IST = ZoneInfo("Asia/Kolkata")


def today_ist() -> date:
    return datetime.now(IST).date()


def award_points(
    points_awarded: dict[str, int],
    key: str,
    is_correct: bool,
    prior_attempts: int,
) -> int:
    """Award 10 pts on first correct try, 5 pts after retry, 0 on wrong or repeat."""
    if not is_correct:
        return 0
    if int(points_awarded.get(key, 0)) > 0:
        return 0
    pts = 10 if prior_attempts == 0 else 5
    points_awarded[key] = pts
    return pts


def record_daily_item(
    db: Session,
    user_id: int,
    lesson_id: int | None,
    kind: str,
    item_key: str,
    is_correct: bool = True,
) -> None:
    """Record deduplicated question/section activity for today (IST) and update streak."""
    if kind not in ("question", "section") or not item_key:
        return

    today = today_ist()
    summary = db.scalar(
        select(DailySummary).where(
            DailySummary.user_id == user_id,
            DailySummary.study_date == today,
        )
    )
    if summary is None:
        summary = DailySummary(
            user_id=user_id,
            study_date=today,
            minutes_spent=0,
            sections_completed=0,
            questions_answered=0,
            questions_correct=0,
            streak_qualified=False,
        )
        db.add(summary)

    existing = db.scalar(
        select(ActivityLog).where(
            ActivityLog.user_id == user_id,
            ActivityLog.lesson_id == lesson_id,
            ActivityLog.kind == kind,
            ActivityLog.activity_date == today,
            ActivityLog.item_key == item_key,
        )
    )
    if existing is not None:
        return

    db.add(
        ActivityLog(
            user_id=user_id,
            lesson_id=lesson_id,
            activity_date=today,
            kind=kind,
            amount=1,
            correct_count=1 if is_correct else 0,
            item_key=item_key,
        )
    )
    if kind == "section":
        summary.sections_completed += 1
    else:
        summary.questions_answered += 1
        if is_correct:
            summary.questions_correct += 1

    if summary.sections_completed >= 1 or summary.questions_answered >= 3 or summary.minutes_spent >= 5:
        summary.streak_qualified = True
