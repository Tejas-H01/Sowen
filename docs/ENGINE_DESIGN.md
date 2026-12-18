# Intelligence Engine Design

## Status
- **Implemented (Phase 1.1):** Deterministic time/timezone calendar classification (`classifyDeadlineCondition`, `getCalendarDateKey`) in `@sowen/domain`.
- **Planned (Phase 2–3):** Five pure TypeScript engines in `@sowen/domain`.

## Core Invariants
1. **Purity & Determinism:** Zero framework/DB/network imports; accept explicit `now: Date` and user `timeZone` inputs.
2. **Dependency Engine (P1):** Finish-to-start DAG, cycle detection in `@sowen/domain`, plus **concurrency-safe server persistence** (optimistic version checks / transactional graph locks—cycle detection alone is insufficient under concurrent requests).
3. **Estimation Engine (P1):** Keeps `originalEstimate`, `adjustedEstimate`, `actualEffort` (from `work_sessions`), and `remainingEffort` distinct; uses robust median historical ratios per category with cold-start fallbacks and confidence explanations.
4. **Feasibility Engine (P1):** Evaluates remaining workload against `availability_rules` + `availability_exceptions` + dependencies; surfaces deadline risks without auto-modifying user deadlines.
5. **Recommendation Engine (P1):** Normalized deterministic scoring of actionable (non-completed, non-cancelled, unblocked) tasks with plain-language explanations.
6. **Recovery Engine (P2):** Proposes overdue recovery plans requiring explicit user approval before mutation.
