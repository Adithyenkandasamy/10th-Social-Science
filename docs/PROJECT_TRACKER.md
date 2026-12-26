# Project Tracker

Last reviewed: 2026-12-26

Use this file as the weekly delivery board. Update the status, owner, and evidence link when a task changes. Keep implementation tasks small enough to finish in one focused session.

## Status legend

- `DONE` — implemented and checked.
- `IN PROGRESS` — actively being built.
- `NEXT` — highest-value ready task.
- `BLOCKED` — needs a decision, source material, or external setup.
- `LATER` — valuable but not part of the current milestone.

## Current milestone: make one chapter production-ready

| ID | Work item | Status | Owner | Definition of done | Evidence / notes |
|---|---|---|---|---|---|
| P0-01 | Learning loop routes | DONE | Product | Home, subject, chapter, Learn, Remember, Play, and Write routes work | `client/src/app/` |
| P0-02 | Local progress tracking | DONE | Frontend | Notes, flashcards, MCQ, matches, timeline, map, written work, weak items, and due dates persist | `client/src/lib/progress.ts` |
| P0-03 | Account progress sync | DONE | Backend | Student progress can sync to the API and fall back to local storage | `/me/progress` |
| P0-04 | Admin streak list | DONE | Full stack | Admin can see students, streak, last study date, notes count, and quiz accuracy | `/admin` |
| P0-05 | Shared completion model | NEXT | Frontend | One content-driven function calculates chapter completion for every UI surface | Avoid hard-coded `12` and chapter-specific labels |
| P0-06 | Next-action recommendation | NEXT | Frontend | Home and chapter hub recommend due weak items before untouched score-more work | Use `getDueItemIds`, `weakItems`, and incomplete activities |
| P0-07 | Pass First path | NEXT | Product + frontend | Student can start a short, minimum-viable path and see completion clearly | Define required notes/questions per chapter |
| P0-08 | Content schema validation | NEXT | QA + backend | Invalid IDs, missing pages, duplicate question IDs, and invalid answer options fail a check | Run in CI and before publishing content |
| P0-09 | History content inventory | IN PROGRESS | Content | Remaining History chapters are listed with source pages and verification status | Textbook PDF is present; only `history-01` JSON exists |
| P0-10 | History QA | BLOCKED | Content reviewer | Every item is checked against the English textbook and marked reviewed | Requires human textbook review |
| P0-11 | Dynamic admin metrics | NEXT | Full stack | Admin totals derive from chapter content and show all available chapters | Current view is hard-coded to `history-01` |
| P0-12 | Build/test pipeline | NEXT | QA | Server tests and client build run in a repeatable environment | Local run currently cannot write required cache/build files |

## Curriculum tracker

| Subject | Chapters available | Content status | Practice status | Verification | Next action |
|---|---:|---|---|---|---|
| History | 1 | Prototype content exists | Learn, Remember, Play, Write present | Not reviewed | Inventory and add remaining chapters |
| Geography | 0 | Not started | Not started | Not started | Extract chapter list and map requirements |
| Civics | 0 | Not started | Not started | Not started | Extract chapter list and question blueprint |
| Economics | 0 | Not started | Not started | Not started | Extract chapter list and data/application blueprint |
| Tamil medium | 0 | Planned | Not started | Not started | Start after English content pipeline is stable |

## Weekly operating rhythm

### Monday — choose the slice

- Pick one student-facing outcome and one supporting task.
- Confirm source pages and acceptance criteria.
- Avoid starting a second chapter until the current chapter has a usable core loop.

### Tuesday–Thursday — build and verify

- Implement the smallest vertical slice.
- Test it with a fresh student account and a returning student.
- Verify content against the textbook as it is added.

### Friday — review evidence

- Run server tests and client build.
- Check mobile layout and offline fallback.
- Update this tracker and record blockers.

## Next 10 working sessions

1. Build shared chapter progress/completion helpers.
2. Make the home page show the next recommended activity.
3. Add the Pass First path for `history-01`.
4. Remove hard-coded Unit 1 counts from admin.
5. Add chapter JSON schema validation.
6. Create a History chapter inventory from the textbook.
7. Add the next History chapter as a complete vertical slice.
8. Verify all `history-01` facts, answers, and page references.
9. Add a weak-topic revision view.
10. Run a fresh-student and returning-student QA pass, then update statuses.

## Decisions still needed

- What is the target board-exam date and weekly study time per student?
- Should the first release be English-only, or must Tamil-medium support start in parallel?
- Which role is the initial customer: individual students, tuition centres, or schools?
- What minimum content quality bar is required before a chapter is visible to students?
- Should teacher reports be private to each class, or should admins have platform-wide access?
