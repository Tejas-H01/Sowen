# Implementation Plan

## Completed Milestones
- **Phase 1.0–1.1:** Initialization audit and monorepo foundation (`packages/contracts`, `packages/domain`, Express 5 health/readiness, React + Vite shell, ADRs).
- **Phase 1.2 & 1.2.1:** Mandatory P0 Core (Auth Option A, profile & password management, personal task CRUD/search/filter/sort/dashboard, strict ownership, lifecycle regression tests).
- **Phase 2.1 (FOCUS):** Timestamp-based Pomodoro, Deep Work, Stopwatch & Manual Effort `work_sessions` and `/focus` UI.
- **Milestone A (PLAN — Estimation):** Median-ratio adaptive estimation engine, accept/dismiss/revise UI.
- **Milestone B (MANAGE/PLAN — Dependencies):** Pure DAG graph validation + MongoDB transaction `graphRevision` concurrency safety.
- **Milestone C (PLAN — Availability & Feasibility):** Weekly windows, exceptions, buffers, and greedy workload feasibility.
- **Milestone D (PLAN — Recommendations & Scheduling):** Weighted deterministic ranking, explainable suggestions, and overlap-safe `planned_blocks`.
- **Milestone E (PLAN — Overdue Recovery):** Approval-gated overdue triage (`reschedule`, `split`, `revise_effort`, `reprioritize`, `allocate_block`).
- **Milestone F (GROW — Personal World & Achievements):** Idempotent `reward_events`, level progression, server-evaluated achievements, and staged SVG garden.
- **Milestone G (Insights & Private Exports):** Timezone-grouped analytics and JSON/formula-safe CSV exports.
- **Milestone H (Offline Sync):** Per-user Dexie IndexedDB task cache, outbox replay, tombstone pulls, and conflict resolution banner.
- **Milestone I–K (Integration, Verification & Docs):** Cross-module replica-set pipeline tests, documentation alignment, and Git push to `origin/main`.

## Remaining / Subsequent Phase
- Product-wide UI/UX visual polish pass (dedicated subsequent prompt).
- Automated Playwright end-to-end browser tests and production cloud hosting setup.
- Pushing `.github/workflows/ci.yml` from an authenticated session with GitHub `workflow` PAT scope.
