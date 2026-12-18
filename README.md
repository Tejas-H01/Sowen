# Sowen — Manage. Plan. Focus. Grow.

Sowen is an intelligent personal To-Do application built as a TypeScript modular monolith for students, developers, and individuals managing multiple commitments.

> **Current Status (Phase 2.1 — P0 Core + Focus Workspace Implemented):** Multi-user registration, login, rotating `HttpOnly` refresh cookies + in-memory JWTs, profile & timezone settings, password change with session revocation, personal task CRUD, completion/reopen, search/filtering/sorting/pagination, timezone-aware `Today` & `Upcoming` views, strict server-side ownership enforcement, and the full **Focus Workspace** (`Pomodoro`, `Deep Work`, `Stopwatch`, `Manual Effort`, authoritative `work_sessions` effort tracking, and task effort aggregation) are implemented and verified. Intelligence engines (`PLAN`), Growth world (`GROW`), and offline sync remain scheduled in subsequent phases.

## Implemented Features (Phase 2.1)

- **Authentication & Sessions:** Registration, login, single-flight silent refresh, refresh token rotation with reuse detection, logout, and logout-all-devices (`crypto.scrypt` password hashing, `HS256` access JWT in memory, `SHA-256` hashed refresh tokens in MongoDB, `Origin` + double-submit CSRF checks, auth rate limiting).
- **Profile & Preferences:** View/edit display name, email (with current-password verification), auto-detected & editable IANA timezone, and password change (revokes active sessions).
- **Personal Task Management:** Create, view, edit (with atomic optimistic `version` conflict checks), soft-delete, complete, reopen, search (`title`/`description`), filter (`status`, `priority`, `category`, `deadlineCondition`), sort (`dueAt`, `priority`, `createdAt`, `updatedAt`), and paginate.
- **Dashboard & Views:** `Today` (personalized greeting, live pending/completed/overdue/due-today/upcoming counts, quick task creation, action lists), `All Tasks`, `Upcoming` (grouped chronologically in user's IANA timezone), and `Settings`.
- **Focus Workspace & Effort Tracking:**
  - Four focus modes: configurable **Pomodoro** (25m/5m/15m defaults, long break after 4 work intervals, explicit interval transitions, break time excluded from effort), **Deep Work** (60m default capped countdown), **Stopwatch** (open-ended), and **Manual Effort** logging (rejects future timestamps).
  - Timestamp-based deterministic timer math in `@sowen/domain` resilient to tab inactivity, page refresh, and navigation, paired with a compact persistent active-session indicator in the sidebar.
  - Database-level single active/paused session enforcement via partial unique index on `work_sessions`, idempotent completion, and authoritative aggregation of actual recorded effort onto tasks without auto-completing tasks.
- **Ownership Enforcement:** Every private endpoint derives `userId` strictly from verified JWT context, rejects client-supplied owner IDs, and returns consistent `404` responses for nonexistent or cross-user tasks.

## Project Structure

```text
sowen/
├── apps/
│   ├── api/                 # Express 5 + Mongoose + Zod + Pino backend
│   └── web/                 # React 19 + Vite + Tailwind + Router + Query + Zustand
├── packages/
│   ├── contracts/           # Shared Zod schemas, API envelopes, auth/task DTOs
│   └── domain/              # Pure framework-independent TS domain & time logic
├── docs/                    # Architecture, data model, API, security, testing, ADRs
├── tests/e2e/               # Playwright E2E directory (future phases)
├── .github/workflows/       # CI workflow
├── docker-compose.yml       # Optional local MongoDB replica set template
├── .env.example             # Backend environment template
├── AGENTS.md                # Persistent engineering workflow and invariants
└── package.json             # npm workspaces root
```

## Setup Instructions

### Prerequisites
- Node.js `v24.19.0` (`.nvmrc` included)
- npm `v11.17.0`
- MongoDB Atlas connection string (or Docker/local MongoDB)

### 1. Install dependencies
```powershell
npm install
```

### 2. Configure backend environment variables
Copy `.env.example` to **`E:\Sowen\apps\api\.env`** and replace `<PASSWORD>` in `MONGODB_URI` with your MongoDB Atlas password and set strong JWT secrets:

```powershell
Copy-Item .env.example apps/api/.env
```

Required variables in `apps/api/.env`:
- `NODE_ENV` (`development` | `test` | `production`)
- `PORT` (default `4000`)
- `LOG_LEVEL` (default `info`)
- `TRUST_PROXY` (`false` locally)
- `MONGODB_URI` (MongoDB Atlas URI for database `sowen`)
- `CORS_ORIGIN` (`http://localhost:5173`)
- `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` (min 32 characters each)
- `JWT_ACCESS_TTL_MINUTES` (default `15`) / `JWT_REFRESH_TTL_DAYS` (default `14`)
- `COOKIE_SECURE` (`false` on local HTTP, `true` in HTTPS production)
- `RATE_LIMIT_WINDOW_MS` (default `900000`) / `RATE_LIMIT_MAX` (default `100`)

### 3. Run in development
```powershell
# Run API (port 4000) and Web (strictPort 5173 with /api proxy)
npm run dev
```

### 4. Verify quality gates
```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

## Privacy & Security Architecture
- Strictly personal workspace: no admin login/dashboard, no task sharing, no cross-user task assignment.
- Access tokens reside in Zustand memory only (never `localStorage`); refresh tokens stay in `HttpOnly`, `SameSite=Lax` cookies scoped to `/api/v1/auth` and hashed with `SHA-256` in MongoDB `auth_sessions`.
- Cookie-authenticated endpoints validate `Origin`/`Referer` and double-submit `sowen_csrf` / `X-CSRF-Token`.
- Express-5-safe `$`/`.` body sanitization, strict Zod `.strict()` schemas, and Pino log redaction protect against injection and credential exposure.
