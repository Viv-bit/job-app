# Full-Stack Web App Blueprint: Personal Job Search, CV Optimization & Application Tracker

## 1. Objective & System Overview
Build a full-stack, cloud-deployed personal web application for automated job discovery, AI-powered CV gap analysis, one-click application tracking, and automated Gmail reply monitoring.
- **Target Timeline:** 7-day MVP build.
- **Deployment Target:** Cloud-hosted full-stack web application (Frontend on Vercel; Backend API + Worker + PostgreSQL on Render/Railway/Neon, or unified Next.js Full-Stack App Router deployed on Vercel with Neon PostgreSQL + Vercel Cron).
- **Architecture Principle:** Strict separation between deterministic pipelines (ATS API polling, URL deduplication, domain-based email filtering) and probabilistic LLM pipelines (CV-to-JD gap analysis, email reply classification).

## 2. Full-Stack Tech Stack
- **Frontend Layer:**
  - **Framework:** Next.js (App Router) + React + TypeScript
  - **Styling & Components:** Tailwind CSS + shadcn/ui + Lucide Icons
  - **State & Data Fetching:** TanStack Query (React Query) for optimistic UI updates (e.g., instant "Mark Applied" state transitions) and server-state caching
- **Backend Layer:**
  - **API Runtime:** Next.js Route Handlers (`app/api/**`) with RESTful JSON endpoints and Zod request/response validation (or standalone Node.js + Fastify service)
  - **Database & ORM:** Cloud PostgreSQL (Neon or Supabase) + Drizzle ORM + `drizzle-kit` migrations
  - **Background Workers / Cron:** Scheduled HTTP cron endpoints (`/api/cron/scrape` and `/api/cron/sync-email`) triggered via Vercel Cron or Upstash QStash
- **AI & External Integrations:**
  - **LLM SDK:** Google Gemini API (`@google/genai`) with strict Zod structured outputs (`responseSchema`)
  - **Email Integration:** Google Gmail API (`googleapis` with `https://www.googleapis.com/auth/gmail.readonly` OAuth 2.0 scope)
  - **Job Discovery:** Public ATS JSON endpoints (Greenhouse, Lever, Ashby) + Web Search API (Tavily or Serper.dev)

## 3. Full-Stack Pages & UI Views (Frontend)
1. **`/login` (Single-User Auth Gate):**
   - Google OAuth sign-in restricted strictly to `ALLOWED_USER_EMAIL` (via Auth.js / NextAuth v5) so only the owner can access the web app.
2. **`/` (Command Center Dashboard):**
   - Top KPI strip: Total Discovered Jobs, High-Fit Matches (Score >= 80), Applied Count, Active Interviews.
   - Quick actions: "Sync Jobs Now", "Sync Gmail Now", and "Add Companies".
3. **`/jobs` (Discovery Feed & Split-Pane CV Evaluator):**
   - Left pane: Filterable job feed (`All`, `High Fit`, `New`, `Shortlisted`) showing company, role, location, ATS source, and Fit Score badge.
   - Right pane: Full Job Description viewer + **"Evaluate CV Fit"** trigger + side-by-side CV Gap Analysis (Missing Keywords + Specific Bullet Rewrites) + sticky **"Mark Applied"** CTA button.
4. **`/tracker` (Application Pipeline Board & Table):**
   - Toggleable Kanban Board and Data Table organized by status: `Applied` -> `Assessment` -> `Interviewing` -> `Offer` / `Rejected`.
   - Clicking any card opens an Application Drawer showing `applied_at` timestamp, saved CV evaluation snapshot, and synced `email_events` timeline.
5. **`/companies` (Company Ingestion & ATS Management):**
   - Bulk CSV uploader and multi-line text paste input (`Company Name`, optional `Careers URL`).
   - Table showing detected root domain, ATS provider (`Greenhouse`, `Lever`, `Ashby`, `Web Search`), last scraped timestamp, and active role count.
6. **`/settings` (Master CV & Integrations):**
   - Markdown editor for the Master CV + target role/location search profile configuration.
   - Gmail OAuth connection status badge ("Connected" / "Reconnect") + manual sync test button.

## 4. Backend API Endpoints (`app/api/**`)
- `GET /api/health` — System & DB health check.
- `GET /api/profile` & `PUT /api/profile` — Read/update Master CV Markdown and target search preferences.
- `GET /api/companies` & `POST /api/companies/bulk` — List companies; ingest CSV/text list, normalize root domains, and auto-probe ATS providers.
- `GET /api/jobs` — Paginated, filterable job list joined with company info and latest CV fit score.
- `POST /api/jobs/[id]/evaluate` — Run Gemini CV-to-JD evaluation (cached by `job_id` + `cv_hash` to prevent redundant LLM calls).
- `PATCH /api/jobs/[id]/status` — Update job status (`shortlisted`, `applied`, `interviewing`, `rejected`, `offer`); sets `applied_at = NOW()` when transitioning to `applied`.
- `GET /api/auth/gmail/connect` & `GET /api/auth/gmail/callback` — OAuth 2.0 flow to authorize read-only Gmail access and encrypt/store refresh token.
- `POST /api/cron/scrape` — Protected worker (`CRON_SECRET`) that polls Greenhouse/Lever/Ashby APIs for tracked companies + runs Search API discovery for new matching companies/roles.
- `POST /api/cron/sync-email` — Protected worker (`CRON_SECRET`) that queries Gmail for replies from applied companies and updates job statuses via LLM classification.

## 5. Database Schema (PostgreSQL + Drizzle ORM)
1. **`user_profile`**
   - `id` (uuid, PK), `email` (text, unique), `master_cv_markdown` (text), `target_roles_json` (jsonb), `gmail_refresh_token_encrypted` (text, nullable), `updated_at` (timestamp)
2. **`companies`**
   - `id` (uuid, PK), `name` (text), `domain` (text, unique), `careers_url` (text, nullable), `ats_provider` (enum: `greenhouse`, `lever`, `ashby`, `web_search`, `unknown`), `ats_board_token` (text, nullable), `source` (enum: `uploaded`, `ai_discovered`), `last_scraped_at` (timestamp, nullable), `created_at` (timestamp)
3. **`jobs`**
   - `id` (uuid, PK), `company_id` (uuid, FK -> `companies.id`), `external_job_id` (text), `title` (text), `location` (text), `job_url` (text, unique), `raw_description` (text), `status` (enum: `new`, `shortlisted`, `applied`, `assessment`, `interviewing`, `rejected`, `offer`, `archived`), `applied_at` (timestamp, nullable), `last_status_update` (timestamp), `created_at` (timestamp)
   - *Constraint:* Unique index on `(company_id, external_job_id)`
4. **`cv_evaluations`**
   - `id` (uuid, PK), `job_id` (uuid, FK -> `jobs.id`), `cv_hash` (text), `fit_score` (integer), `missing_keywords_json` (jsonb), `strengths_json` (jsonb), `suggested_edits_json` (jsonb: `{ section, current_bullet, recommended_bullet, rationale }[]`), `created_at` (timestamp)
   - *Constraint:* Unique index on `(job_id, cv_hash)`
5. **`email_events`**
   - `id` (uuid, PK), `job_id` (uuid, FK -> `jobs.id`), `gmail_message_id` (text, unique), `sender` (text), `subject` (text), `snippet` (text), `classified_status` (enum: `application_confirmation`, `assessment_invite`, `interview_invite`, `rejection`, `offer`, `unrelated`), `confidence` (real), `received_at` (timestamp)

## 6. Deterministic Email Matching & Classification Pipeline
1. **Deterministic Query Construction:** Collect all `companies` with at least one `job` in `status IN ('applied', 'assessment', 'interviewing')`. Build Gmail search queries matching `from:@<company.domain>` OR `subject:"<company.name>"` OR common ATS senders (`greenhouse-mail.io`, `ashbyhq.com`, `lever.co`) with `after:<earliest_applied_unix_timestamp>`.
2. **Idempotency Gate:** Skip any message whose `gmail_message_id` already exists in `email_events`.
3. **LLM Classification:** Send email `sender`, `subject`, and plain-text body snippet to Gemini with a strict Zod schema returning `{ matched_company_name, classified_status, confidence, summary }`.
4. **State Transition:** If `confidence >= 0.80` and `classified_status` maps to a stage change (`assessment_invite` -> `assessment`, `interview_invite` -> `interviewing`, `rejection` -> `rejected`, `offer` -> `offer`), update `jobs.status` and `jobs.last_status_update`.

## 7. Security & Cloud Deployment Requirements
- Lock down all frontend routes and `/api/*` routes via session middleware checking `session.user.email === process.env.ALLOWED_USER_EMAIL`.
- Protect `/api/cron/*` routes via `Authorization: Bearer <CRON_SECRET>`.
- Encrypt `gmail_refresh_token_encrypted` using Node `crypto` AES-256-GCM and `ENCRYPTION_KEY`.
- Include a complete `.env.example` and `vercel.json` (configuring daily scrape cron and hourly Gmail sync cron).

## 8. Execution Instructions for Antigravity CLI
1. Start in **Plan Mode** (`Shift+Tab`). Read this `SPEC.md` completely before generating any code.
2. Output a phased full-stack implementation plan covering:
   - Phase 1: Project scaffold, Tailwind/shadcn setup, Drizzle PostgreSQL schema, and single-user Auth.js protection.
   - Phase 2: Backend ATS scrapers (Greenhouse/Lever/Ashby), Search API discovery, and `/companies` bulk ingestion UI.
   - Phase 3: Gemini CV Evaluator API (with `cv_hash` caching) and `/jobs` split-pane UI.
   - Phase 4: `/tracker` Kanban/Table pipeline + 1-click "Mark Applied" workflow.
   - Phase 5: Gmail OAuth 2.0 integration, AES-256 token encryption, email sync cron worker, and `vercel.json`.
3. Wait for my approval on the plan, then execute Phase 1 and verify with `npx tsc --noEmit` before moving to Phase 2.
