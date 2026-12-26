# Project rules: 10th Social Science learning app

## Goal
Help Tamil Nadu Class 10 (Samacheer Kalvi) students, especially weak learners, score better in Social Science. English medium first. Full scope is in docs/PLAN.md.

## Stack
- Next.js (App Router) + TypeScript + Tailwind CSS, website first (desktop-friendly, responsive)
- Content: one JSON file per chapter in public/content/. No chapter text hardcoded in components
- Progress: localStorage behind one module (src/lib/progress.ts) so it can move to a database later
- AI: small FastAPI service in server/. API keys only in server/.env, never in frontend code or git

## Rules
- Use only facts from the textbook PDF. Never invent dates, names, places or answers. If unclear, set "reviewed": false and add a "note"
- Simple English, short sentences
- Clear, distraction-free UI: high contrast, crisp typography, generous whitespace, no generic AI gradients or cluttered card grids; works cleanly on desktop and mobile
- No login. Ask for a nickname only; collect no personal data
- Not in this release: mobile app / offline PWA, normal tests, mock exams, Tamil medium, teacher view. Keep "ta" fields possible in the data
- Build one phase at a time. After each phase run the build, check it in the browser, report, and wait for approval
