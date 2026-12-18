# System Architecture

## Implemented Modular Monolith
- **Monorepo (`npm workspaces`):** `apps/api`, `apps/web`, `packages/contracts`, `packages/domain`.
- **Shared Packages:**
  - `@sowen/contracts`: Shared Zod request/response schemas, API envelopes, and DTO types.
  - `@sowen/domain`: Pure TypeScript business engines (`time`, `focusMath`, `estimation`, `dependencies`, `availability`, `recommendations`, `recovery`, `progression`, `insights`). ESLint `no-restricted-imports` guarantees zero imports from React, Express, Mongoose, MongoDB, or Zod.
- **Backend (`apps/api`):** Express 5 + TypeScript ESM layered into `routes/` -> `services/` -> Mongoose `models/` + `@sowen/domain`. Includes Zod env validation, MongoDB Atlas connection manager, graceful shutdown, Helmet, strict CORS (`http://localhost:5173`), 100 KB JSON limits, Express-5-safe `$`/`.` body sanitization, Pino credential-redacted logging, `GET /api/v1/health` (liveness), and `GET /api/v1/ready` (MongoDB ping readiness).
- **Frontend (`apps/web`):** React 19 + Vite + Tailwind CSS v4 + React Router + TanStack Query + Zustand + Dexie IndexedDB (`sowen_db_<userId>`), communicating via `/api/v1/*` Vite dev proxy across all 8 active navigation destinations (`/today`, `/tasks`, `/upcoming`, `/planner`, `/focus`, `/world`, `/insights`, `/settings`).

## Core Architectural Invariants
- **Ownership Enforcement:** Every private query and mutation derives identity exclusively from `req.auth.userId`.
- **Timestamps & Timezones:** Persist timestamps in UTC; evaluate calendar boundaries (`Today`, `Upcoming`, availability windows, daily insights) in the user's explicit IANA timezone.
- **Concurrency & Idempotency:** Optimistic `version` checks on task/focus/block mutations, per-user `graphRevision` + MongoDB transactions on dependency and batch schedule mutations, and database unique indexes on `reward_events` and `sync_operations`.
