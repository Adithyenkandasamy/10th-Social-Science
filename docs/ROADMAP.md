# 10th Social Science Learning Platform Roadmap

This roadmap turns the current single-chapter prototype into a dependable Class 10 learning product for students who need a clear pass-first path and teachers who need evidence of progress.

## Product outcomes

1. A student can study one small concept, practise it, see mistakes explained, and know what to do next.
2. A weak student gets a short, achievable daily plan instead of an overwhelming syllabus.
3. A parent or teacher can see consistency, weak chapters, and whether practice is improving accuracy.
4. Every question and note is traceable to the official SCERT textbook before it is marked ready.

## Current baseline

- Student flow exists: Home → Subject → Chapter → Learn / Remember / Play / Write.
- `history-01` is the only available chapter.
- `history-01` currently contains 12 notes, 9 glossary words, 8 timeline events, 6 map places, 10 questions, and 5 matching pairs.
- Progress supports local storage, optional account sync, streaks, weak items, due items, and basic spaced review fields.
- FastAPI supports textbook access, chapter access, student accounts, progress sync, and an admin student-streak endpoint.
- Admin UI is limited to student streaks and hard-coded `history-01` metrics.

## Delivery sequence

### Phase 0 — Stabilise the learning loop (1 week)

- [ ] Add a real chapter completion calculation shared by the home page, chapter hub, and admin.
- [ ] Make “What should I study next?” use due items, weak items, and incomplete activities.
- [ ] Add a visible Pass First path: 1-mark questions, essential notes, and a minimum completion target.
- [ ] Add empty/error/offline states for content, login, and progress sync.
- [ ] Add automated validation for chapter JSON shape and question references.

**Exit criteria:** A new student can complete one 15-minute session, leave, return, and see the next recommended activity without losing progress.

### Phase 1 — Finish the first subject (2–3 weeks)

- [ ] Add the remaining History chapters from the English textbook.
- [ ] Verify every note, answer, page number, map location, and model-answer key point against the PDF.
- [ ] Add chapter metadata: syllabus order, estimated minutes, pass-first count, score-more count, and review status.
- [ ] Add chapter-level progress cards and a weak-topic revision queue.
- [ ] Replace hard-coded admin labels such as “Unit 1 Notes 12” with content-driven values.

**Exit criteria:** History is navigable end-to-end, every chapter has verified core practice, and a teacher can identify students who need revision.

### Phase 2 — Complete the curriculum (4–6 weeks)

- [ ] Add Geography chapters and Tamil Nadu / India map activities.
- [ ] Add Civics chapters with constitution, institutions, and comparison questions.
- [ ] Add Economics chapters with definitions, data interpretation, and application questions.
- [ ] Add subject-level study plans and chapter ordering.
- [ ] Keep unverified content clearly labelled and excluded from “ready” progress.

**Exit criteria:** All four subjects have a consistent minimum learning loop: notes, glossary, objective practice, written practice, and progress tracking.

### Phase 3 — Teacher and class support (3–4 weeks)

- [ ] Add school, class, join code, and teacher roles.
- [ ] Let teachers assign a chapter or revision set with a due date.
- [ ] Show class activity, completion, accuracy, weak topics, and students inactive for 3+ days.
- [ ] Add a student detail view with recent sessions and recommended intervention.
- [ ] Add CSV export for weekly parent/teacher reports.

**Exit criteria:** A teacher can create a class, assign work, and act on a useful weekly report without inspecting raw data.

### Phase 4 — Exam readiness and production (4–6 weeks)

- [ ] Add timed chapter tests and full board-style mock exams.
- [ ] Track marks by 1-, 2-, and 5-mark questions.
- [ ] Add answer review with model-answer key points and self-check.
- [ ] Add rate limiting, audit logs, migrations, backups, and deployment checks.
- [ ] Add Tamil-medium content and language switching after the English content pipeline is reliable.

**Exit criteria:** A student can take a timed test, understand the result, and receive a revision plan based on marks lost.

## Product rules

- Keep the next action obvious: one primary button per screen.
- Design for low confidence: short instructions, hints before failure, and retry paths.
- Reward consistency and improvement, not only high scores.
- Do not claim content is complete until it has passed textbook verification.
- Prefer content-driven calculations over hard-coded chapter names or totals.

## Key metrics

Track these weekly once enough students use the app:

- First-session completion rate.
- Students returning on day 2 and day 7.
- Pass-first completion rate per chapter.
- Objective accuracy before and after revision.
- Percentage of weak items reviewed by their due date.
- Students inactive for 3+ days.
- Content verification coverage by subject and chapter.
