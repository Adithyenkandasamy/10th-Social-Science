from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models.curriculum import LessonProgress, Subject
from app.models.user import User
from app.schemas.curriculum import LessonSummaryOut, SubjectDetailOut, SubjectOut
from app.security import get_optional_user


router = APIRouter(tags=["curriculum"])


def _progress_map_for_user(db: Session, user: User | None) -> dict[int, LessonProgress]:
    if user is None:
        return {}
    rows = db.scalars(select(LessonProgress).where(LessonProgress.user_id == user.id)).all()
    return {row.lesson_id: row for row in rows}


def _to_lesson_out(lesson, progress: LessonProgress | None) -> LessonSummaryOut:
    return LessonSummaryOut(
        id=lesson.id,
        lesson_number=lesson.lesson_number,
        slug=lesson.slug,
        title=lesson.title,
        is_published=lesson.is_published,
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
            published_count=sum(1 for lesson in subject.lessons if lesson.is_published),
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
        published_count=sum(1 for lesson in ordered_lessons if lesson.is_published),
        completion_pct=_compute_subject_completion(ordered_lessons, progress_map),
        lessons=[_to_lesson_out(lesson, progress_map.get(lesson.id)) for lesson in ordered_lessons],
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
            output.append(_to_lesson_out(lesson, progress_map.get(lesson.id)))
    return output
