# Intelligence Engine Design

All five engines reside inside `@sowen/domain` as pure, framework-independent TypeScript modules accepting explicit `now: Date` and `timeZone` inputs.

## 1. Adaptive Estimation Engine (`estimation.ts`)
- **Inputs:** Completed non-deleted historical tasks with valid positive `originalEstimateMinutes` and completed `work_sessions` actual effort (`>= 60` seconds). Cancelled sessions and unestimated tasks are excluded.
- **Thresholds & Hierarchy (`ESTIMATION_POLICY`):**
  - Sample ratio per task clamped to `[0.25, 4.0]`.
  - `< 3` samples: retain original estimate (`cold_start`).
  - `3..7` samples: `low` confidence; `8..14`: `medium`; `>= 15`: `high` confidence.
  - Prefer category-specific median actual-to-estimated ratio when `>= 3` samples exist for that category; otherwise fall back to user-wide baseline.
  - Bounded overall adjustment factor `[0.5, 2.5]`.
- **Distinct Effort Concepts:** Preserves `originalEstimateMinutes`, `suggestedAdjustedMinutes`, `acceptedAdjustedMinutes`, `actualEffortMinutes`, and `remainingEffortMinutes` separately; flags over-estimate incomplete tasks (`isOverEstimate`) without overwriting original estimates.

## 2. Task Dependency Engine (`dependencies.ts`)
- **Model:** Directed acyclic graph (finish-to-start prerequisites) persisted on `Task.dependsOnTaskIds`.
- **Algorithms:** DFS cycle detection, Kahn/topological sorting, transitive prerequisite expansion, and downstream impact counting.
- **Concurrency Safety:** Mutations in `dependencies.service.ts` run inside MongoDB sessions/transactions bumping `User.graphRevision` via conditional update to serialize concurrent edge additions for the same user.

## 3. Availability & Feasibility Engine (`availability.ts`)
- **Capacity Generation:** Expands weekly recurring windows, date-specific exceptions (`isUnavailable` / custom windows), hourly buffers (`bufferMinutesPerHour`), and already-approved `planned_blocks` into contiguous available slots in the user's IANA timezone.
- **Deadline-Aware Greedy Heuristic:** Topologically orders tasks with deadline/priority sorting and allocates effective remaining effort across sequential slots before each deadline without double-counting time. Clearly reports `feasible`, `at_risk`, `overloaded`, `blocked`, or `insufficient_data` without claiming global mathematical optimality or auto-modifying deadlines.

## 4. Recommendation & Scheduling Engine (`recommendations.ts`)
- **Deterministic Weights (`RECOMMENDATION_WEIGHTS`):** `deadlineUrgency: 0.30`, `priority: 0.20`, `downstreamImpact: 0.20`, `windowFit: 0.15`, `deadlineRisk: 0.10`, `existingProgress: 0.05`.
- **Filtering & Explainability:** Excludes `completed` and blocked tasks from immediately actionable recommendations; generates plain-language reasons and score breakdowns.
- **Schedule Suggestions:** Allocates top-ranked actionable tasks into open slots respectings break preferences and creates draft blocks requiring explicit approval.

## 5. Overdue Recovery Engine (`recovery.ts`)
- Evaluates overdue pending tasks, blocked dependencies, and remaining horizon capacity.
- Proposes explainable recovery actions (`reschedule`, `split`, `revise_effort`, `reprioritize`, `allocate_block`, or dependency inspection); mutations only execute upon user confirmation via `/api/v1/planner/recovery/apply`.
