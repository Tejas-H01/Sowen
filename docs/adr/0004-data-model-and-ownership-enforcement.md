# ADR 0004: Data Ownership, Concurrency-Safe Mutations, and Authoritative Ledgers

- **Status:** Accepted
- **Date:** 2026-12-18

## Context
Private user data must never leak across accounts, effort tracking must stay accurate, and gamification rewards must not be exploitable.

## Decision
- Every private Mongoose document includes `userId` and is queried exclusively with `req.auth.userId`.
- Persist timestamps in UTC; evaluate calendar boundaries using each user's IANA timezone.
- Keep `work_sessions` authoritative for actual effort (separate from `remainingEffort`), and `reward_events` authoritative and idempotent for progression (`{ userId, idempotencyKey }` unique index).
- Dependency graph writes will enforce concurrency safety (optimistic versioning / transactional checks) in addition to cycle detection.

## Consequences
- Eliminates cross-user data leaks and reward farming on task reopen/re-complete.
- Requires MongoDB Atlas replica-set semantics for multi-document transactions when introduced in Phase 2/3.
