# SaaS Scaling & Agent Plan

## Vision
Evolve the Tamil Nadu Class 10 Social Science learning app from a single-chapter prototype into a full **multi-school / tuition-center SaaS platform** focused on helping weak learners pass and score higher.

---

## Architecture at Scale
- **Frontend (`client/`):** Next.js (App Router) + TypeScript + Tailwind CSS. Clean, distraction-free study UI with role-based views (`student`, `teacher`, `admin`).
- **Backend (`server/`):** FastAPI (Dockerized) serving textbook content, authentication, streak & spaced-repetition progress, analytics, and school/class management.
- **Database (Neon PostgreSQL):** Multi-tenant schema (`schools`, `classes`, `users`, `user_progress`, `test_attempts`, `subscriptions`).
- **Content (`client/public/content/` + `Books/`):** One verified JSON file per chapter across History, Geography, Civics, and Economics, strictly grounded in the SCERT textbook PDFs.

---

## SaaS Roadmap

### Stage 1: Full Curriculum Coverage (Current Next Step)
- Extract all chapters across **History, Geography, Civics, and Economics** from `Books/10th_Social Science_EM_Text.pdf` into `client/public/content/`.
- Add Tamil Nadu & India SVG maps for Geography and History map-locating games.
- Keep `"reviewed": false` until human/QA verification against the PDF.

### Stage 2: Multi-Tenant Schools, Classes & Teacher Dashboard (Post-V1)
- Version 1 ships with **Student** and **Admin** roles only; the PostgreSQL schema (`classes`, `class_memberships`, `assignments`) is kept extendable for teachers.
- In Stage 2, add `schools` and activate the `teacher` role so teachers can create classes, monitor student daily streaks, see weak topics per chapter, and assign revision sets.

### Stage 3: Mock Exams, Leaderboards & Billing
- Timed 1-mark, 2-mark, and 5-mark chapter tests and full 100-mark board mock exams.
- Class-level streak leaderboards and weekly progress reports.
- Subscription tiers (Free solo student tier, Paid Pro student tier, School / Tuition Center seat plans).

### Stage 4: Production Hardening & Tamil Medium
- Alembic database migrations for Neon Postgres.
- Rate limiting, audit logs, and automated CI/CD checks.
- Tamil medium support using `"ta"` fields in chapter JSONs and `Books/10th_Social Science_TM_Text.pdf`.

---

## Agent Team Structure
When scaling with parallel agents, work is divided cleanly by ownership:

1. **`content-writer` (`client/public/content/*.json`)**
   - Reads `Books/10th_Social Science_EM_Text.pdf` (via `pdftotext` / `/books` API).
   - Produces chapter JSONs (notes, glossary words, timeline events, map places, 1/2/5-mark questions, matches) with zero invented facts.
2. **`ui-builder` (`client/src/**`)**
   - Builds student learning screens, teacher/admin dashboards, and responsive study layouts in Next.js + Tailwind.
3. **`backend-engineer` (`server/app/**`)**
   - Maintains FastAPI endpoints, JWT auth, Neon Postgres schema/migrations, admin seeding (`python -m app.seed`), and multi-tenant APIs.
4. **`qa-checker` (Verification)**
   - Runs `pytest`, `npm run build`, and verifies every chapter JSON item against the textbook PDF before marking `"reviewed": true`.
