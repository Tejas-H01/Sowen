# Sowen — Product Requirements Document (PRD)

## Status
- **Implemented:** Phase 1.1 foundation only (workspace, health/readiness API, navigation shell).
- **Approved Architecture:** P0–P2 scope, four pillars, prohibited features.
- **Future Functionality:** P0 Auth & Task CRUD (Phase 1.2), P1 Focus & Intelligence Engines (Phase 2), P2 Growth & Offline Sync (Phase 3).

## Confirmed Product Scope
1. **MANAGE (P0/P1):** Multi-user personal registration/login/logout, profile & password management, task CRUD, completion/reopen, priorities, due date/time, starter categories (`Study`, `Work`, `Personal`, `Health`, `Other`), search/filtering/sorting, dashboard (`Today` default landing view, pending, completed, overdue, upcoming), and finish-to-start dependencies (P1).
2. **PLAN (P1/P2):** Deterministic Estimation, Dependency, Feasibility, Recommendation, and Recovery engines in `packages/domain`.
3. **FOCUS (P1):** Task-linked Pomodoro, deep work, stopwatch, manual effort logging, timestamp-based persistence across browser refresh.
4. **GROW (P2):** Optional, non-punitive evolving SVG environment and idempotent achievements.

## Explicitly Prohibited
- Administrator login or admin dashboard.
- Task sharing or assignment between users.
- Cross-user resource access or public leaderboards.
- External AI APIs or destructive streak resets.
