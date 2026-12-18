# API Contract

## Implemented Endpoints (Phase 1.2)

### System
- `GET /api/v1/health` — Process liveness (`200 OK`).
- `GET /api/v1/ready` — MongoDB readiness ping (`200 OK` or `503 SERVICE_UNAVAILABLE`).

### Authentication (`/api/v1/auth`)
- `POST /api/v1/auth/register` — Rate-limited. Validates `RegisterRequestSchema`, creates user + active session, sets `sowen_refresh` + `sowen_csrf` cookies, returns `201` `{ user, accessToken }`.
- `POST /api/v1/auth/login` — Rate-limited. Validates `LoginRequestSchema`, verifies `scrypt` hash, returns generic `401` on invalid credentials, sets cookies, returns `200` `{ user, accessToken }`.
- `POST /api/v1/auth/refresh` — Rate-limited + `Origin`/`X-CSRF-Token`. Rotates refresh token and detects reuse (revoking token family on replay).
- `POST /api/v1/auth/logout` — `Origin`/`X-CSRF-Token`. Revokes current session and clears auth cookies.
- `POST /api/v1/auth/logout-all` — `Bearer` auth required. Revokes all active sessions for `req.auth.userId`.

### User Profile (`/api/v1/users`) — `Bearer` auth required
- `GET /api/v1/users/me` — Returns authenticated user's profile (`{ user }`).
- `PATCH /api/v1/users/me` — Updates `displayName`, `timezone`, and/or `email` (requires `currentPassword` when email changes).
- `POST /api/v1/users/me/password` — Verifies `currentPassword`, updates `scrypt` hash, revokes all active sessions, and clears auth cookies.

### Tasks (`/api/v1/tasks`) — `Bearer` auth + strict `req.auth.userId` ownership required
- `GET /api/v1/tasks/dashboard` — Returns timezone-evaluated counts (`pending`, `completed`, `overdue`, `dueToday`, `upcoming`) and categorized task lists.
- `GET /api/v1/tasks` — Paginated list supporting `search`, `status`, `priority`, `category`, `deadlineCondition`, `sortBy`, `sortOrder`, `page`, `limit`.
- `POST /api/v1/tasks` — Creates task (`.strict()` rejects client-supplied owner IDs; auto-generates `clientUuid` if omitted).
- `GET /api/v1/tasks/:id` — Returns single task (`404 NOT_FOUND` for nonexistent or other-user tasks).
- `PATCH /api/v1/tasks/:id` — Atomic `version`-checked partial update (`409 CONFLICT` on stale version).
- `POST /api/v1/tasks/:id/complete` — Marks task `completed` with UTC `completedAt` and increments `version`.
- `POST /api/v1/tasks/:id/reopen` — Reopens task to `pending`, clears `completedAt`, and increments `version`.
- `DELETE /api/v1/tasks/:id` — Soft-deletes task (`deletedAt`) scoped by `userId`.

### Focus Sessions (`/api/v1/focus-sessions`) — Implemented (Phase 2.1, `Bearer` auth + ownership required)
- `POST /api/v1/focus-sessions/start` — Starts `pomodoro`, `deep_work`, or `stopwatch` session (`409` if an active/paused session already exists; `404` if `taskId` is not owned).
- `GET /api/v1/focus-sessions/active` — Retrieves current active/paused session and `serverNow` for timestamp restoration.
- `POST /api/v1/focus-sessions/:id/pause` — Atomically pauses an active session (`version`-checked).
- `POST /api/v1/focus-sessions/:id/resume` — Atomically resumes a paused session and accumulates paused duration.
- `POST /api/v1/focus-sessions/:id/advance` — Explicitly transitions Pomodoro interval (`work` -> `short_break`/`long_break`, or break -> `work`) excluding break duration from effort.
- `POST /api/v1/focus-sessions/:id/finish` — Idempotently completes a session, calculating authoritative `actualEffortSeconds` server-side from timestamps.
- `POST /api/v1/focus-sessions/:id/cancel` — Cancels an active/paused session with `0` recorded effort.
- `POST /api/v1/focus-sessions/manual` — Logs completed manual effort (`1..1440` min, rejects future `workedAt` timestamps).
- `GET /api/v1/focus-sessions` — Paginated session history (`taskId`, `mode`, `status` filters).
- `GET /api/v1/focus-sessions/stats/daily` — Today's focus seconds/minutes and completed count evaluated in the user's IANA timezone.
- `GET /api/v1/focus-sessions/tasks/:taskId/summary` — Authoritative effort summary and recent sessions for an owned task.

## Planned Endpoint Groups (Future Phases)
- **P1 (Phase 2.2+):** `/api/v1/tasks/:id/dependencies`, `/api/v1/availability/*`, `/api/v1/planner/*`.
- **P2 (Phase 3):** `/api/v1/planner/recovery`, `/api/v1/world`, `/api/v1/achievements`, `/api/v1/sync`, `/api/v1/exports/*`.
