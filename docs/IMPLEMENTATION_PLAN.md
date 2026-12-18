# Implementation Plan

## Completed
- **Phase 1.0:** Initialization audit.
- **Phase 1.1:** Foundation (monorepo, `@sowen/contracts`, `@sowen/domain`, Express 5 health/readiness, React + Vite shell, CI, docs & ADRs).
- **Phase 1.2 (P0 — Mandatory Core):**
  - Auth Option A (`register`, `login`, `refresh` rotation + reuse detection, `logout`, `logout-all`), `crypto.scrypt`, CSRF/Origin protection, auth rate limiting.
  - Profile view/edit, auto-detected/editable IANA timezone, and password change with session revocation.
  - Personal task CRUD, complete/reopen, soft delete, atomic `version` conflict checks, search/filter/sort/pagination, and strict ownership enforcement.
  - Real `Today`, `All Tasks`, `Upcoming`, `Settings`, `Login`, and `Register` UI views.
  - Unit + isolated `MongoMemoryServer` integration tests covering auth, tasks, timezone boundaries, and cross-user isolation.

- **Phase 2.1 (P1 — Focus Workspace & Effort Tracking):**
  - Pure timestamp-based timer & Pomodoro math in `@sowen/domain`.
  - `work_sessions` collection with DB-level single active/paused session partial unique index.
  - `/api/v1/focus-sessions/*` REST endpoints with atomic version checks, idempotent completion, and strict ownership.
  - Quiet `/focus` workspace UI, compact sidebar active-session banner, task `Focus` quick-start button, and authoritative task effort aggregation.

## Next Phases
- **Phase 2.2 (P1 — Deterministic Planning Engines):** Concurrency-safe finish-to-start dependencies, median-ratio Estimation Engine (consuming `work_sessions`), Availability & Feasibility Engine, and Explainable Recommendations.
- **Phase 3 (P2 — Extended Experience):** Overdue Recovery, SVG `My World` & idempotent achievements, Dexie offline cache/sync (if schedule permits), Insights, JSON/CSV exports, and Playwright E2E.
