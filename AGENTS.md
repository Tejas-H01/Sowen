# AGENTS.md — Persistent Engineering Instructions for Sowen

## 1. Product Identity & Scope Discipline
- **Sowen** ("Manage. Plan. Focus. Grow.") is an intelligent personal To-Do application.
- Personal task management is the primary identity; intelligence engines, focus sessions, and visual progression enhance it rather than replacing it.
- **Explicitly Prohibited:** Administrator login/dashboard, multi-user task sharing, task assignment to other users, accessing another user's private resources, external AI APIs, microservices, public leaderboards, destructive streak resets.

## 2. Standard Engineering Workflow
For every development phase:
1. Audit existing code and relevant `docs/` before making changes.
2. Identify current implementation status and gaps.
3. Propose a scoped implementation plan and affected files.
4. Obtain approval before substantial implementation.
5. Implement only the approved scope.
6. Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` (plus targeted verification).
7. Report exact observed results, limitations, and unresolved issues.
8. Update `docs/` and ADRs whenever decisions or status change.

Never fabricate test results, conceal failing checks, rewrite unrelated working code, or present placeholder behavior as production-ready.

## 3. Non-Negotiable Architectural Invariants
- **Pure Domain (`packages/domain`):** Must remain 100% independent of React, Express, Mongoose, MongoDB, browser APIs, and network services. Pass `now: Date` explicitly to time-sensitive functions for deterministic testing.
- **Shared Contracts (`packages/contracts`):** All API request/response DTOs and Zod schemas live here.
- **Ownership Enforcement:** Every private backend resource must derive identity exclusively from verified authentication context (`req.auth.userId`), never from client-supplied user IDs.
- **Timestamps & Timezones:** Persist timestamps in UTC; use the user's explicit IANA timezone for calendar calculations (`Today`, `Upcoming`, availability/feasibility).
- **Concurrency-Safe Dependencies:** Cycle detection alone is insufficient; graph mutations must be concurrency-safe when implemented.
- **Authoritative Effort:** `work_sessions` records are the authoritative source of actual effort. Treat `remainingEffort` and `elapsedEffort` separately; never silently overwrite user estimates.
- **Authoritative Idempotent Progression:** `reward_events` ledger is authoritative for progression and must be idempotent (reopening/re-completing tasks cannot mint duplicate rewards).
- **Offline Boundaries:** IndexedDB user namespacing (`sowen_db_<userId>`) provides logical isolation, not encryption or authentication. Clear local caches safely on logout; require re-authentication when refresh sessions expire.
- **Security:** Use `crypto.scrypt` for passwords, short-lived access JWT in memory + rotating `HttpOnly` refresh cookie (hashed server-side), CSRF/Origin protections on cookie-authenticated endpoints, strict Zod validation, NoSQL key sanitization, and credential-redacted logging.

## 4. Workspace Commands
- `npm run dev` — Run `apps/api` and `apps/web` concurrently in development mode.
- `npm run typecheck` — Typecheck all workspaces.
- `npm run lint` — Lint all workspaces.
- `npm test` — Run Vitest suites across packages and apps.
- `npm run build` — Build shared packages, API, and Web production bundles.
