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

## Next Phases
- **Phase 2 (P1 — Core Differentiation):** Focus workspace (`work_sessions`, Pomodoro/Deep Work/Stopwatch/Manual effort), concurrency-safe finish-to-start dependencies, Estimation Engine, Availability & Feasibility Engine, and Explainable Recommendations.
- **Phase 3 (P2 — Extended Experience):** Overdue Recovery, SVG `My World` & idempotent achievements, Dexie offline cache/sync (if schedule permits), Insights, JSON/CSV exports, and Playwright E2E.
