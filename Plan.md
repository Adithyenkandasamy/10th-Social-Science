# 10th Social Science: Study Website Plan

## 1. Goal
A website for 10th standard students (Tamil Nadu textbook) who find Social Science hard. Everything needed to study is inside the app, so they don't have to open the book. English medium first, Tamil later. It must work on laptops and phone screens.

## 2. Tech
- Frontend: Next.js, Tailwind, shadcn/ui, Framer Motion, Lucide
- Backend: FastAPI
- Database: PostgreSQL
- Login: Google sign-in

## 3. App flow
Intro page (short summary + Google login) → first time only: confirm name, type school → Overview

Lesson list → Lesson → Learn → Remember → Practice → Write → Lesson test → progress, roadmap and streak update

All lessons are open. The roadmap only suggests an order.

## 4. Student pages
**Left slide panel:** Overview, History, Geography, Civics, Economics, Timeline, Maps, Old Questions.

**Overview**
- Middle: roadmap, status, pending lessons, "Continue studying", "Revise today", weak topics
- Right: streak calendar and today's tracking
- Every lesson shows its name and a completion bar (0 to 100%)

**Inside a lesson**
- Learn: the full lesson in short simple sections, word meanings, images, story view (cause → event → result), 2-3 quick check questions after each section
- Remember: cards for people and events, flashcards ("I know it" / "Show again"), timeline, memory tricks
- Practice: choose, fill in the blanks, correct statement, match, timeline ordering
- Write: 2 and 5 marks, distinguish, give reasons. Student writes first, then sees key points and a model answer
- Map: only for lessons that need it
- Lesson test: short mixed test

**Timeline tab:** years and events in order, filtered by lesson.
**Maps tab:** separate World, India, Rivers and Tamil Nadu maps, each with Learn and Mark the Location modes.
**Old Questions tab:** filter by year, lesson and marks. Only real past papers, checked before adding.

## 5. Daily tracking (shown on Overview)
- Today's goal (default: 1 lesson section and 10 questions)
- Today's minutes, sections finished, questions answered, score
- Streak count and calendar; tap a date to see that day's work
- Weekly chart
- A streak day needs a real activity (a section or 10 questions), not only login
- Study time pauses when the tab is hidden or the student is idle
- A day is midnight to midnight, India time (Asia/Kolkata)

## 6. Knowledge improvement
- Spaced revision: wrong answers return after 1, 3 and 7 days
- Simple explanation for every wrong answer
- Weak topics list
- Completion bar: Learn 40%, Remember 20%, Practice 20%, Write 20%

## 7. Admin (self-managed)
One admin role. The admin email is set once in the backend settings (ADMIN_EMAIL), and everything else is managed from the panel.

- Dashboard: students, active today, average completion, hardest lessons
- Import: upload lesson JSON, preview, publish
- Lessons: edit notes, words, images; draft or published
- Questions: edit all question types and answers
- People, Timeline, Maps, Old Questions
- Students: school, progress, daily time, score, streak, inactive 3+ days, block
- Reports: mistakes reported by students

Only verified content is visible to students. Students get a "Report mistake" button.

## 8. UI
- Premium, clean, soft cards, plenty of space, light and dark
- Subject colours: History amber, Geography green, Civics blue, Economics purple
- Large readable text; font that supports Tamil
- Progress rings, roadmap path, card flips, smooth bars, small completion celebration
- Keep study screens calm: no animation behind reading text

## 9. Lessons
**History**
1. Outbreak of World War I and Its Aftermath
2. The World between Two World Wars
3. World War II
4. The World after World War II
5. Social and Religious Reform Movements in the 19th Century
6. Early Revolts against British Rule in Tamil Nadu
7. Anti-Colonial Movements and the Birth of Nationalism
8. Nationalism: Gandhian Phase
9. Freedom Struggle in Tamil Nadu
10. Social Transformation in Tamil Nadu

**Geography**
1. India: Location, Relief and Drainage
2. Climate and Natural Vegetation of India
3. India: Agriculture
4. India: Resources and Industries
5. India: Population, Transport, Communication and Trade
6. Physical Geography of Tamil Nadu
7. Human Geography of Tamil Nadu

**Civics**
1. Indian Constitution
2. Central Government
3. State Government
4. India's Foreign Policy
5. India's International Relations

**Economics**
1. Gross Domestic Product and its Growth: an Introduction
2. Globalization and Trade
3. Food Security and Nutrition
4. Government and Taxes
5. Industrial Clusters in Tamil Nadu

## 10. Content extraction (source: Books/10th_Social Science_EM_Text.pdf)
1. Split the PDF by lesson
2. Extract text in correct two-column reading order
3. Extract images, maps and captions
4. Save in this format:

```
content/history/01-world-war-1/
  notes.json  words.json  people.json  timeline.json  exercises.json  images/
```

5. Check every lesson against the book, especially years and answers. Answers not given in the book must be worked out and verified.

Missing pictures can come from Wikimedia Commons; keep the source and licence.

**Rule for the coding agent:** use only the textbook and verified sources. Never invent facts, dates, answers or past questions.

## 11. Database tables
users, subjects, lessons, sections, words, people, timeline_events, questions, old_questions, map_points, attempts, revision_queue, lesson_progress, activity_log, daily_summary, reports

## 12. API groups
- /auth: Google login, current user, profile
- /subjects, /lessons: content and progress
- /practice: questions, submit answers, revision
- /timeline, /maps, /old-questions
- /tracking: heartbeat, today, calendar, weekly
- /admin: import, content, students, reports (admin only)

## 13. Security and privacy
- Verify the Google token in the backend; use httpOnly cookies
- Check the admin role on every /admin endpoint
- Store only name, email, school and study data
- Secrets stay in .env files and are never committed

## 14. Build order
1. Setup, Google login, database, layout with left panel
2. History Lesson 1 extraction, admin import and verify, Learn and Practice
3. Daily tracking, streak calendar, completion bar
4. Remember, Write, lesson test, spaced revision
5. **Test with a few real students and fix problems**
6. Admin editing and student pages; all remaining lessons
7. Timeline tab, Maps, Old Questions, reports

**Later:** Tamil medium, AI doubt chat (textbook answers only), voice reading, leaderboard, mock exams, other subjects with one gateway.

## 15. First version is done when
A student can log in with Google, finish History Lesson 1, take the test, and see today's tracking and streak. The admin can import, verify and publish that lesson and see the student's progress.
