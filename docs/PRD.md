# Sowen — Product Requirements Document (PRD)

## Status
- **Implemented (P0–P3 Functional Core, Milestones A–I):** Full multi-user personal task management, Focus effort workspace, deterministic Adaptation/Dependency/Availability/Recommendation/Recovery engines, Private SVG World & idempotent achievements, Insights & JSON/CSV exports, and Dexie/IndexedDB offline task synchronization.
- **Deferred (Subsequent Phase):** Product-wide UI/UX visual polish, production hosting/deployment, and headless Playwright browser E2E suite.

## Confirmed Product Scope
1. **MANAGE (P0/P1):** Personal registration/login/logout, profile & password management, task CRUD, completion/reopen, priorities, deadlines, starter categories (`Study`, `Work`, `Personal`, `Health`, `Other`), search/filtering/sorting/pagination, `Today`/`All Tasks`/`Upcoming` views, and concurrency-safe finish-to-start dependencies.
2. **PLAN (P1/P2):** Pure TypeScript deterministic Estimation, Dependency, Availability/Feasibility, Recommendation/Scheduling, and Overdue Recovery engines in `@sowen/domain`.
3. **FOCUS (P1):** Task-linked Pomodoro, Deep Work, Stopwatch, and Manual Effort logging backed by timestamp math and UTC `work_sessions` records.
4. **GROW (P2):** Private, non-punitive SVG personal garden (`My World`), idempotent XP/level progression, and server-evaluated achievements.
5. **INSIGHTS, EXPORTS & OFFLINE (P2/P3):** Timezone-aware productivity analytics, JSON/CSV personal archive exports, and Dexie IndexedDB offline task CRUD + outbox synchronization.

## Explicitly Prohibited
- Administrator login or admin dashboard.
- Task sharing or assignment between users.
- Cross-user resource access or public leaderboards.
- External AI APIs or destructive streak resets.
