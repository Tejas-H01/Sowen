# Offline & Sync Design

## Status
- **Implemented (Milestone H):** User-scoped Dexie IndexedDB cache (`sowen_db_<userId>`), persistent mutation outbox, offline task creation/edit/complete/reopen/delete/search/filter, automatic reconnect sync manager, idempotent server replay (`POST /api/v1/sync/tasks`), tombstone delta pulls (`GET /api/v1/sync/tasks/pull`), and interactive conflict resolution (`OfflineStatusBanner`).
- **Scope Boundary:** Focus sessions, dependency mutations, planner scheduling, and world mutations remain online-only; offline functionality focuses reliably on personal task management.

## Protocol & Security Boundaries
- **Logical Isolation Only:** `sowen_db_<userId>` separates per-account caches logically; it is **not encryption or offline authentication**. Neither access JWTs nor refresh cookies are stored in IndexedDB or `localStorage`.
- **Safe Logout & Password Change:** `useLogoutMutation`, `useLogoutAllMutation`, and `useChangePasswordMutation` delete the active user's IndexedDB database and clear TanStack Query caches. Logout UI prompts for confirmation if unsynchronized outbox or conflict items remain.
- **Expired Sessions:** If synchronization receives `401 Unauthorized`, the sync status pauses in `auth_required` preserving unsent outbox entries until the user re-authenticates.
- **Idempotency & Conflict Safety:** Each queued client action carries a unique `operationId`, `clientUuid`, and `baseVersion`. The server logs processed operations in `sync_operations` (`{ userId, operationId }` unique index) for exact duplicate replay, rejects stale versions with `status: 'conflict'` (returning the authoritative server task), and exposes soft-delete tombstones via `/sync/tasks/pull`.
