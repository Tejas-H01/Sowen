# ADR 0005: Offline-First Dexie Cache and Synchronization Boundaries

- **Status:** Accepted (Implementation deferred to Phase 3; not active in Phase 1.1)
- **Date:** 2026-12-18

## Context
Sowen targets offline-capable personal task management while keeping MongoDB Atlas as the authoritative persistent store.

## Decision
- Use client-generated UUIDs for offline-capable resources (`tasks`, `work_sessions`).
- Namespace IndexedDB per user (`sowen_db_<userId>`) and treat this as logical isolation only—never as encryption or authentication.
- Wipe local user caches on logout and pause sync until re-authentication if refresh sessions expire.

## Consequences
- Prevents cross-account local data leakage on shared browsers.
- Safely defers full outbox sync (`sync_operations`) until P0/P1 vertical slices are complete and verified.
