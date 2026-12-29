from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Subject(Base):
    __tablename__ = "subjects"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    color_token: Mapped[str] = mapped_column(String(30), nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, nullable=False)

    lessons = relationship("Lesson", back_populates="subject", order_by="Lesson.lesson_number")


class Lesson(Base):
    __tablename__ = "lessons"
    __table_args__ = (UniqueConstraint("subject_id", "lesson_number", name="uq_subject_lesson_number"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    lesson_number: Mapped[int] = mapped_column(Integer, nullable=False)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    is_published: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    has_map: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    subject = relationship("Subject", back_populates="lessons")
    progress_records = relationship("LessonProgress", back_populates="lesson", cascade="all, delete-orphan")


class LessonProgress(Base):
    __tablename__ = "lesson_progress"
    __table_args__ = (UniqueConstraint("user_id", "lesson_id", name="uq_user_lesson_progress"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    learn_pct: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    remember_pct: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    practice_pct: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    write_pct: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_pct: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completed_sections: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    completed_flashcards: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    practice_state: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    written_state: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    remember_state: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    map_state: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    points_awarded: Mapped[str] = mapped_column(Text, nullable=False, default="{}", server_default="{}")
    one_mark_studied: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    two_mark_state: Mapped[str] = mapped_column(Text, nullable=False, default="{}", server_default="{}")
    five_mark_state: Mapped[str] = mapped_column(Text, nullable=False, default="{}", server_default="{}")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    user = relationship("User", back_populates="lesson_progress")
    lesson = relationship("Lesson", back_populates="progress_records")
