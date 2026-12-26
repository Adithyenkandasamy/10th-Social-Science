# Final plan (Version 1)

## Guided student flow
`Understand -> Practise -> Remember -> Write -> Revise`

- One obvious primary action on Home: **Continue Learning** (auto-recommends the next step from completed activities, wrong answers, due revision items, and chapter progress).
- No upfront learning-path chooser. Optional actions (**Revise My Mistakes**, **Quick Revision**, **Practise More**, **Try a Challenge**) appear after completing the main chapter flow.

## Version 1 roles
- **Student**: sign in, learn, practise, track progress/streaks/badges, revise mistakes, offline PWA + auto-sync.
- **Admin**: manage users/classes, review and publish chapters, view student streaks and audit logs.
- *(Teacher sign-in, teacher dashboard, assignments, and reports are deferred to later; DB schema remains extendable.)*

## Phases
1. **School Pilot (Current):** English-medium History Unit 1 (`history-01`), PWA + offline sync, Student & Admin roles, guided flow, streaks & badges.
2. **Social Science Expansion:** Remaining History chapters, Geography, Civics, Economics, and maps/timelines.
3. **Teacher & School SaaS:** Teacher sign-in, class management, assignments, reports, and multi-school support.
4. **Tamil Medium & Future:** Tamil content (`"ta"` fields), audio read-aloud, mock exams, optional AI features.
