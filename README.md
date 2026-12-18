# Sowen — Manage. Plan. Focus. Grow.

Sowen is an offline-capable personal To-Do and intelligent productivity workspace designed for students and software developers, built as a Full Stack Developer internship submission for GetFly Technologies.

Personal task management remains Sowen's primary identity; deterministic intelligence engines, timestamp-based focus sessions, private SVG world progression, and idempotent offline sync augment task execution rather than replacing it.

## Implemented Product Pillars

- **MANAGE:** Multi-user personal registration/login/logout, profile & password management, task CRUD, completion & reopening, priorities (`low`, `medium`, `high`), starter categories (`Study`, `Work`, `Personal`, `Health`, `Other`), due date/time with explicit IANA timezone calculations, search/filtering/sorting/pagination, `Today` / `All Tasks` / `Upcoming` views, and concurrency-safe finish-to-start task dependencies.
- **PLAN:** Pure TypeScript deterministic engines in `@sowen/domain`:
  - **Adaptive Estimation Engine:** Robust median actual-to-estimated historical ratios per category with user-wide fallback, bounded factors (`[0.5, 2.5]`), sample-confidence badges, accept/dismiss feedback, and manual remaining-effort revision without overwriting original estimates.
  - **Dependency Engine:** Finish-to-start DAG cycle detection, topological ordering, blocked/actionable derivation, downstream impact counts, and MongoDB transaction + `graphRevision` concurrency safety.
  - **Availability & Feasibility Engine:** Weekly recurring time windows, date-specific exceptions, hourly buffers, deadline-aware greedy allocation across unblocked work, and honest feasibility labels.
  - **Recommendation & Scheduling Engine:** Normalized weighted ranking (`deadlineUrgency` 0.30, `priority` 0.20, `downstreamImpact` 0.20, `windowFit` 0.15, `deadlineRisk` 0.10, `existingProgress` 0.05) with plain-language reasons, suggested daily/upcoming work blocks, and overlap-safe approved `planned_blocks` distinct from actual work sessions.
  - **Overdue Recovery Engine:** Identifies overdue backlog without auto-mutating commitments and executes approval-gated reschedule, split, remaining-effort revision, or extra block actions.
- **FOCUS:** Authoritative `work_sessions` collection (Pomodoro with work/break transitions, Deep Work countdown, open-ended Stopwatch, and Manual Effort logging), server-derived UTC timestamp math, DB-level single active/paused session lock, refresh-resilient banner, and direct task effort aggregation.
- **GROW:** Private, non-punitive SVG personal garden (`My World`), server-authoritative idempotent `reward_events` ledger (preventing XP farming on task reopen/re-completion or manual logs), deterministic levels, unlockable landscape elements, and server-evaluated achievements.
- **INSIGHTS, EXPORTS & OFFLINE SYNC:** Timezone-grouped focus & estimation analytics, private JSON & formula-safe CSV exports, plus per-user Dexie IndexedDB offline task caching, mutation outbox, idempotent `sync_operations` batch replay, tombstones, and conflict resolution.

## Architecture & Security Highlights

- **Monorepo (`npm workspaces`):** `apps/web` (React 19, Vite, TypeScript, Tailwind CSS v4, TanStack Query, Zustand, Dexie), `apps/api` (Express 5, Mongoose, MongoDB Atlas, Zod, Pino), `packages/domain` (zero-dependency pure TS engines enforced via ESLint), `packages/contracts` (shared Zod DTOs).
- **Strict Ownership & Prohibition Scope:** Every private endpoint scopes queries exclusively by `req.auth.userId`. No admin login, multi-user task sharing, task assignment, external AI APIs, or public leaderboards exist.
- **Auth Option A:** Node.js `crypto.scrypt` password hashing, short-lived `HS256` access JWT in Zustand memory, rotating `HttpOnly` refresh cookie (`sowen_refresh`) with `SHA-256` server hash & token-family reuse detection, plus `Origin` and double-submit `X-CSRF-Token` validation.
- **Offline Boundary:** IndexedDB stores (`sowen_db_<userId>`) provide logical user separation—not encryption or offline authentication—never store tokens, prompt before discarding unsynced changes on logout, and wipe on explicit sign-out or password change.

## Project Structure

```text
sowen/
├── apps/
│   ├── api/        # Express 5 REST API, Mongoose models, transactional services & tests
│   └── web/        # React 19 + Vite workspace, Dexie offline cache & Vitest tests
├── packages/
│   ├── contracts/  # Shared Zod request/response schemas and DTOs
│   └── domain/     # Framework-independent deterministic planning, timer, growth & insight engines
├── docs/           # Architecture, Data Model, API Contract, Engine & Security specs + ADRs
├── .env.example    # Environment template (secrets never committed)
└── package.json    # Workspace scripts
```

## Setup & Environment Variables

1. Install dependencies (Node.js `v24.x` LTS / npm `11.x` recommended):
   ```bash
   npm install
   ```
2. Create `apps/api/.env` from `.env.example` and configure your MongoDB Atlas password and secrets:
   ```dotenv
   NODE_ENV=development
   PORT=4000
   MONGODB_URI=mongodb+srv://sowen_app:<PASSWORD>@sowen-cluster.q2cnnxo.mongodb.net/sowen?retryWrites=true&w=majority
   CORS_ORIGIN=http://localhost:5173
   LOG_LEVEL=info
   JWT_ACCESS_SECRET=<min-32-character-random-secret>
   ACCESS_TOKEN_TTL_SECONDS=900
   REFRESH_TOKEN_TTL_DAYS=7
   ```
3. Run development servers concurrently (API on `:4000`, Vite frontend on `:5173` proxying `/api`):
   ```bash
   npm run dev
   ```

## Verification Commands

```bash
npm run typecheck   # Build shared packages & typecheck all workspaces
npm run lint        # ESLint across packages & apps (including pure domain import guard)
npm test            # Run all Vitest unit, Dexie, isolated MongoDB & replica-set integration tests
npm run build       # Build contracts, domain, Express API, and Vite production bundle
```

## Known Scope & Limitations

- Local `.github/workflows/ci.yml` exists locally for CI configuration but is omitted from Git push when the local PAT lacks GitHub `workflow` scope.
- Automated verification covers unit, contract, Supertest, isolated `MongoMemoryServer`, `MongoMemoryReplSet` transaction/concurrency, `fake-indexeddb`, and live HTTP readiness/proxy tests; interactive visual browser automation via headless DevTools was unavailable in this environment and relies on manual smoke testing against `http://localhost:5173`.
