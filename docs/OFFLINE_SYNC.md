# Offline & Sync Design

## Status
- **Implemented (Phase 1.1):** Client UUID contract (`UuidSchema`) only. IndexedDB/Dexie sync is **deferred to Phase 3** (or post-P1 if time requires); offline support is explicitly not claimed yet.

## Planned Architecture & Boundaries
- **Logical Isolation Only:** IndexedDB databases are namespaced per user (`sowen_db_<userId>`). This provides **logical isolation only, not encryption or authentication**.
- **Safe Logout:** Explicit logout must wipe the user's local IndexedDB store and query caches.
- **Auth Expiry Offline:** Cached reads and queued outbox mutations (`sync_operations`) may proceed locally for an already-authenticated session, but synchronization requires a valid server session—expired/revoked sessions prompt re-authentication before flushing mutations.
- **Idempotency & Conflicts:** Client-generated UUIDs, record `version` numbers, `deletedAt` tombstones, and `sync_operations` prevent duplicate creation and detect concurrent edits.
