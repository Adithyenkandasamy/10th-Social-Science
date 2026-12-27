from pydantic import BaseModel, ConfigDict, Field


class _PreserveBase(BaseModel):
    model_config = ConfigDict(extra="allow")


class AdminSectionItem(_PreserveBase):
    title: str = Field(..., min_length=1)
    bullets: list[str] = Field(default_factory=list)
    note: str | None = None
    image: str | None = None
    page: int = Field(..., ge=1)
    check: bool | None = None


class AdminWordItem(_PreserveBase):
    word: str = Field(..., min_length=1)
    meaning: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None
    note: str | None = None


class AdminPersonItem(_PreserveBase):
    name: str = Field(..., min_length=1)
    role: str = Field(..., min_length=1)
    image: str | None = None
    page: int = Field(..., ge=1)
    check: bool | None = None
    note: str | None = None


class AdminTimelineItem(_PreserveBase):
    year: str = Field(..., min_length=1)
    event: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None
    note: str | None = None


class AdminMcqItem(_PreserveBase):
    q: str = Field(..., min_length=1)
    options: list[str] = Field(..., min_length=2)
    answer: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None
    note: str | None = None


class AdminFillItem(_PreserveBase):
    q: str = Field(..., min_length=1)
    answer: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None
    note: str | None = None


class AdminStatementItem(_PreserveBase):
    q: str = Field(..., min_length=1)
    items: list[str] = Field(default_factory=list)
    options: list[str] = Field(..., min_length=2)
    answer: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None
    note: str | None = None


class AdminMatchItem(_PreserveBase):
    left: str = Field(..., min_length=1)
    right: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None
    note: str | None = None


class AdminWrittenItem(_PreserveBase):
    q: str = Field(..., min_length=1)
    marks: int = Field(..., ge=1, le=10)
    answer: str = Field(..., min_length=1)
    page: int = Field(..., ge=1)
    check: bool | None = None
    note: str | None = None


class AdminLessonUpdateRequest(_PreserveBase):
    title: str = Field(..., min_length=1)
    sections: list[AdminSectionItem]
    words: list[AdminWordItem]
    people: list[AdminPersonItem]
    timeline: list[AdminTimelineItem]
    mcq: list[AdminMcqItem]
    fill: list[AdminFillItem]
    statements: list[AdminStatementItem]
    match: list[AdminMatchItem]
    written: list[AdminWrittenItem]


class AdminVerifyRequest(BaseModel):
    verified: bool


class AdminLessonListItem(BaseModel):
    subject: str
    subject_name: str
    number: int
    title: str
    verified: bool
    sections_count: int
    check_count: int
    notes_count: int
    page_range: dict[str, int] | None = None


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
    verified_lessons: int
    total_lessons_with_content: int
    inactive_3_plus_count: int
    hardest_lessons: list[AdminHardestLessonOut]


class AdminStudentSummaryOut(BaseModel):
    id: int
    name: str
    email: str
    school: str | None
    is_blocked: bool
    onboarding_completed: bool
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


class AdminBlockStudentRequest(BaseModel):
    blocked: bool
