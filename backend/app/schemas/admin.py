from pydantic import BaseModel


class AdminHardestLessonOut(BaseModel):
    subject: str
    lesson_number: int
    title: str
    avg_completion_pct: int
    accuracy_pct: int | None
    questions_answered: int


class AdminDashboardOut(BaseModel):
    total_students: int
    active_today: int
    average_completion_pct: int
    available_lessons: int
    inactive_3_plus_count: int
    hardest_lessons: list[AdminHardestLessonOut]


class AdminStudentSummaryOut(BaseModel):
    id: int
    name: str
    email: str
    school: str | None
    onboarding_completed: bool
    points: int = 0
    overall_completion_pct: int
    lessons_started: int
    today_minutes: int
    today_sections: int
    today_questions: int
    today_score_pct: int | None
    total_minutes: int
    total_questions: int
    overall_score_pct: int | None
    streak_days: int
    last_active_date: str | None
    inactive_3_plus_days: bool
    created_at: str


class AdminStudentLessonProgressOut(BaseModel):
    lesson_id: int
    subject: str
    subject_name: str
    lesson_number: int
    title: str
    learn_pct: int
    remember_pct: int
    practice_pct: int
    write_pct: int
    total_pct: int
    updated_at: str | None


class AdminStudentDayOut(BaseModel):
    study_date: str
    minutes_spent: int
    sections_completed: int
    questions_answered: int
    questions_correct: int
    score_pct: int | None
    streak_qualified: bool


class AdminStudentDetailOut(BaseModel):
    student: AdminStudentSummaryOut
    lessons: list[AdminStudentLessonProgressOut]
    recent_days: list[AdminStudentDayOut]
