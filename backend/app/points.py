from datetime import date, datetime
from zoneinfo import ZoneInfo
from sqlalchemy import and_, or_, select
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


def _get_or_create_daily_summary(db: Session, user_id: int, today: date) -> DailySummary:
    for obj in db.new:
        if isinstance(obj, DailySummary) and obj.user_id == user_id and obj.study_date == today:
            return obj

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
        db.flush()
    return summary


def _update_streak_qualification(summary: DailySummary) -> None:
    if summary.sections_completed >= 1 or summary.questions_answered >= 3 or summary.minutes_spent >= 5:
        summary.streak_qualified = True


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
    summary = _get_or_create_daily_summary(db, user_id, today)

    for obj in db.new:
        if (
            isinstance(obj, ActivityLog)
            and obj.user_id == user_id
            and obj.lesson_id == lesson_id
            and obj.kind == kind
            and obj.activity_date == today
            and obj.item_key == item_key
        ):
            return

    existing = db.scalar(
        select(ActivityLog.id).where(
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

    _update_streak_qualification(summary)


def record_daily_items(
    db: Session,
    user_id: int,
    items: list[tuple[int | None, str, str, bool]],
) -> None:
    """Batch-record deduplicated activity items for today (IST) in minimal DB round-trips."""
    filtered = [
        (lesson_id, kind, item_key, is_correct)
        for lesson_id, kind, item_key, is_correct in items
        if kind in ("question", "section") and item_key
    ]
    if not filtered:
        return

    today = today_ist()
    summary = _get_or_create_daily_summary(db, user_id, today)

    # Collect keys already pending in session
    existing_pairs: set[tuple[int | None, str, str]] = {
        (obj.lesson_id, obj.kind, obj.item_key)
        for obj in db.new
        if isinstance(obj, ActivityLog)
        and obj.user_id == user_id
        and obj.activity_date == today
        and obj.item_key
    }

    # Query existing rows in one round-trip grouped by (lesson_id, kind)
    grouped_keys: dict[tuple[int | None, str], set[str]] = {}
    for lesson_id, kind, item_key, _ in filtered:
        grouped_keys.setdefault((lesson_id, kind), set()).add(item_key)

    clauses = []
    for (lesson_id, kind), keys in grouped_keys.items():
        lesson_cond = (
            ActivityLog.lesson_id.is_(None)
            if lesson_id is None
            else (ActivityLog.lesson_id == lesson_id)
        )
        clauses.append(
            and_(
                lesson_cond,
                ActivityLog.kind == kind,
                ActivityLog.item_key.in_(list(keys)),
            )
        )

    if clauses:
        rows = db.execute(
            select(ActivityLog.lesson_id, ActivityLog.kind, ActivityLog.item_key).where(
                ActivityLog.user_id == user_id,
                ActivityLog.activity_date == today,
                or_(*clauses),
            )
        ).all()
        for l_id, k, i_key in rows:
            if i_key:
                existing_pairs.add((l_id, k, i_key))

    for lesson_id, kind, item_key, is_correct in filtered:
        pair = (lesson_id, kind, item_key)
        if pair in existing_pairs:
            continue
        existing_pairs.add(pair)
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

    _update_streak_qualification(summary)
