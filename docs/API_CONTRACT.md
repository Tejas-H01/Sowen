# API Contract

All private endpoints require `Authorization: Bearer <accessToken>` and derive identity exclusively from `req.auth.userId`. Nonexistent IDs and cross-user IDs uniformly return `404 NOT_FOUND`.

## System
- `GET /api/v1/health` — Process liveness (`200 OK`).
- `GET /api/v1/ready` — MongoDB readiness ping (`200 OK` or `503 SERVICE_UNAVAILABLE`).

## Authentication (`/api/v1/auth`)
- `POST /api/v1/auth/register` — Rate-limited. Creates user + session, sets `sowen_refresh` + `sowen_csrf` cookies, returns `201` `{ user, accessToken }`.
- `POST /api/v1/auth/login` — Rate-limited. Verifies `scrypt` hash, returns generic `401` on invalid credentials, sets cookies, returns `200` `{ user, accessToken }`.
- `POST /api/v1/auth/refresh` — Rate-limited + `Origin`/`X-CSRF-Token`. Rotates refresh token with token-family reuse detection.
- `POST /api/v1/auth/logout` — `Origin`/`X-CSRF-Token`. Revokes current session and clears cookies.
- `POST /api/v1/auth/logout-all` — `Bearer` auth. Revokes all active sessions for the user.

## User Profile (`/api/v1/users`)
- `GET /api/v1/users/me` — Returns `{ user }`.
- `PATCH /api/v1/users/me` — Updates `displayName`, `timezone`, and/or `email` (`currentPassword` required for email changes).
- `POST /api/v1/users/me/password` — Verifies `currentPassword`, rotates `scrypt` hash, revokes all active sessions, and clears auth cookies.

## Tasks, Estimation & Dependencies (`/api/v1/tasks`)
- `GET /api/v1/tasks/dashboard` — Timezone-evaluated counts and categorized lists.
- `GET /api/v1/tasks/estimation-profile` — Historical median calibration summary by category and overall.
- `GET /api/v1/tasks/dependencies/graph` — All active task nodes and dependency edges for DAG inspection.
- `GET /api/v1/tasks` — Paginated list supporting `search`, `status`, `priority`, `category`, `deadlineCondition`, `sortBy`, `sortOrder`, `page`, `limit`.
- `POST /api/v1/tasks` — Creates personal task with `.strict()` validation and auto-generated `clientUuid`.
- `GET /api/v1/tasks/:id` — Returns single task with `estimation` and `dependencies` summaries.
- `PATCH /api/v1/tasks/:id` — Atomic `version`-checked partial update (`409` on conflict).
- `POST /api/v1/tasks/:id/complete` — Rejects blocked tasks (`409`), marks `completed`, triggers idempotent XP/achievement evaluation.
- `POST /api/v1/tasks/:id/reopen` — Reopens task (`pending`) without minting repeat rewards.
- `POST /api/v1/tasks/:id/estimation/accept` — Stores `acceptedAdjustedMinutes` without overwriting `originalEstimateMinutes`.
- `POST /api/v1/tasks/:id/estimation/dismiss` — Dismisses current suggestion.
- `PATCH /api/v1/tasks/:id/remaining-effort` — Updates user-revised remaining minutes.
- `GET /api/v1/tasks/:id/dependencies` — Direct/transitive prerequisites, dependent tasks, blocking reasons.
- `POST /api/v1/tasks/:id/dependencies` — Transaction + `graphRevision` cycle-safe prerequisite addition (`409` on cycle).
- `DELETE /api/v1/tasks/:id/dependencies/:prerequisiteId` — Removes prerequisite edge.
- `DELETE /api/v1/tasks/:id` — Soft-deletes task (`deletedAt`) after cleaning downstream edge references cleanly.

## Focus Sessions (`/api/v1/focus-sessions`)
- `POST /api/v1/focus-sessions/start` — Starts `pomodoro`, `deep_work`, or `stopwatch` session (`409` if another active/paused session exists).
- `GET /api/v1/focus-sessions/active` — Retrieves active/paused session + `serverNow`.
- `POST /api/v1/focus-sessions/:id/pause` / `resume` / `advance` — Atomic `version`-checked lifecycle controls.
- `POST /api/v1/focus-sessions/:id/finish` — Idempotent server-calculated completion + reward evaluation.
- `POST /api/v1/focus-sessions/:id/cancel` — Cancels with `0` recorded effort.
- `POST /api/v1/focus-sessions/manual` — Logs manual effort (`1..1440` min, rejects future `workedAt`, grants `0` XP).
- `GET /api/v1/focus-sessions` — Paginated history.
- `GET /api/v1/focus-sessions/stats/daily` — Today's focus total in user's IANA timezone.
- `GET /api/v1/focus-sessions/tasks/:taskId/summary` — Authoritative effort totals and session history per task.

## Availability (`/api/v1/availability`)
- `GET /api/v1/availability/policy` / `PUT /api/v1/availability/policy` — Weekly recurring windows (`0..6`), buffer & break settings.
- `GET /api/v1/availability/exceptions` / `POST /api/v1/availability/exceptions` / `DELETE /api/v1/availability/exceptions/:id` — Date-specific overrides or unavailable days.
- `GET /api/v1/availability/feasibility?horizonDays=14` — Deadline-aware capacity & workload feasibility analysis.

## Planner, Recommendations, Approved Blocks & Recovery (`/api/v1/planner`)
- `GET /api/v1/planner/recommendations` — Deterministic scored ranking of actionable tasks with explanations.
- `GET /api/v1/planner/schedule/suggest?horizonDays=7` — Suggested daily/upcoming work blocks and unscheduled items.
- `GET /api/v1/planner/blocks` — Lists user-approved `planned_blocks`.
- `POST /api/v1/planner/blocks` / `POST /api/v1/planner/blocks/batch` — Overlap-checked single or transactional batch approval of planned blocks.
- `PATCH /api/v1/planner/blocks/:id` / `DELETE /api/v1/planner/blocks/:id` — Edit or remove approved blocks.
- `GET /api/v1/planner/recovery` — Overdue backlog and explainable recovery suggestions (read-only).
- `POST /api/v1/planner/recovery/apply` — Approval-gated transactional execution (`reschedule`, `split`, `revise_effort`, `reprioritize`, `allocate_block`).

## World, Insights, Exports & Offline Sync
- `GET /api/v1/world` — Authoritative XP, level, world elements, achievements, and recent `reward_events`.
- `GET /api/v1/insights?days=14` — Timezone-grouped daily/mode/category analytics and estimation accuracy.
- `GET /api/v1/exports/json` — Private JSON archive download (excludes password hashes and session secrets).
- `GET /api/v1/exports/csv` — Private CSV archive with RFC 4180 quoting and CSV formula injection neutralization.
- `POST /api/v1/sync/tasks` — Ordered, idempotent (`operationId`) batch replay of offline task mutations (`create`, `update`, `complete`, `reopen`, `delete`) returning `applied`, `conflict`, or `rejected` statuses.
- `GET /api/v1/sync/tasks/pull?since=<ISO>` — Incremental task & soft-delete tombstone sync feed.
