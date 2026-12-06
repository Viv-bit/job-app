# GEMINI.md — Project Engineering Standards & Agent Rules

## 1. Project Context
- **Blueprint Reference:** Always adhere to `@SPEC.md` for product requirements, database schema, and phased execution milestones.
- **System Type:** Single-tenant, cloud-deployed full-stack web application (Next.js App Router + TypeScript + PostgreSQL/Drizzle + Gemini API + Gmail API).

## 2. Core Architectural Principles
1. **Deterministic First, LLM Second:**
   - Never use an LLM for tasks that can be solved deterministically (e.g., URL deduplication, root domain extraction, ATS endpoint probing, date filtering, or matching `from:@company.com` email headers).
   - Reserve LLM calls strictly for semantic evaluation (CV-to-JD gap analysis) and unstructured intent classification (classifying matched recruiter emails).
2. **Idempotency Everywhere:**
   - Every ingestion pipeline (ATS scraping, web search discovery, Gmail sync) must be safely re-runnable without creating duplicate database records. Always use `onConflictDoNothing()` / `onConflictDoUpdate()` backed by database unique constraints (`(company_id, external_job_id)`, `job_url`, `gmail_message_id`, `(job_id, cv_hash)`).
3. **Cache Expensive Operations:**
   - Hash the user's `master_cv_markdown` (SHA-256) before calling Gemini for CV evaluation. Check `cv_evaluations` for `(job_id, cv_hash)` first; return the cached record if it exists unless `forceRefresh: true` is explicitly passed.

## 3. Tech Stack & Coding Conventions
- **TypeScript:** Strict mode (`"strict": true`). Never use `any`; define explicit interfaces or infer types from Drizzle schemas (`typeof jobs.$inferSelect`) and Zod schemas (`z.infer<typeof ...>`).
- **Validation:** Validate all incoming API request bodies, query parameters, and external LLM/API responses with **Zod**.
- **Gemini SDK (`@google/genai`):**
  - Always use structured JSON outputs (`responseMimeType: "application/json"` + `responseSchema`) for CV evaluations and email classifications.
  - Wrap external API calls in retry logic with exponential backoff for transient `429` / `503` errors.
- **Frontend & UI:**
  - Use **Next.js App Router** Server Components for initial data fetching where appropriate, and **TanStack Query** for client-side mutations (e.g., optimistic UI updates on "Mark Applied") and filter state.
  - Keep UI components modular inside `src/components/<feature>/` and shared primitives in `src/components/ui/`.
- **Backend & Database:**
  - Isolate database queries inside `src/server/db/queries/` and external integrations inside `src/server/services/` (`ats/`, `gmail/`, `ai/`, `search/`). Keep Next.js route handlers (`src/app/api/**`) thin—validate input, check auth, call service, return JSON.

## 4. Security & Privacy Guardrails
- **Single-User Authorization:** Every non-public page and `/api/*` endpoint (except `/api/auth/*`, `/api/health`, and `/api/cron/*`) must verify that the authenticated session email strictly equals `process.env.ALLOWED_USER_EMAIL`.
- **Cron Protection:** All `/api/cron/*` routes must verify `Authorization: Bearer ${process.env.CRON_SECRET}` before executing.
- **Secret & PII Hygiene:**
  - Encrypt `gmail_refresh_token_encrypted` at rest using AES-256-GCM (`src/server/lib/crypto.ts`).
  - Request strictly `https://www.googleapis.com/auth/gmail.readonly` for Gmail OAuth—never request send or modify scopes.
  - Never log raw CV text, OAuth tokens, or full email bodies to `console.log` / `console.error`.

## 5. Mandatory CLI Workflow & Verification Rules
- **Plan Before Coding:** For any multi-file feature or new phase, present a concise file-by-file plan and wait for confirmation before modifying files.
- **Self-Verification After Edits:** Before concluding any implementation task, run:
  1. `npx tsc --noEmit` (must pass with zero TypeScript errors)
  2. `npm run lint` (if configured)
  - Fix any compiler or lint errors immediately rather than leaving broken builds.
- **Database Changes:** Whenever `src/server/db/schema.ts` is modified, generate or push migrations cleanly and keep `.env.example` updated whenever new environment variables are introduced.
