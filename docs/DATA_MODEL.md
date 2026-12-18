# Data Model

## Implemented Collections & Indexes (Phase 1.2)

### `users` (`UserModel`)
- Fields: `email` (lowercase, trimmed), `passwordHash` (`select: false`), `displayName`, `timezone` (IANA identifier, default `UTC`), `createdAt`, `updatedAt`.
- Indexes: `{ email: 1 }` (`unique: true`).

### `auth_sessions` (`AuthSessionModel`)
- Fields: `userId` (`ObjectId` ref `User`), `familyId`, `tokenHash` (`SHA-256`), `status` (`active | rotated | revoked`), `expiresAt`, `revokedAt`, `userAgent`, `createdAt`, `updatedAt`.
- Indexes: `{ tokenHash: 1 }` (`unique: true`), `{ userId: 1, status: 1 }`, `{ familyId: 1 }`, `{ expiresAt: 1 }` (`expireAfterSeconds: 0` TTL).

### `tasks` (`TaskModel`)
- Fields: `clientUuid`, `userId` (`ObjectId` ref `User`), `title`, `description`, `priority` (`low | medium | high`), `category` (`Study | Work | Personal | Health | Other`), `status` (`pending | completed`), `dueAt` (UTC), `originalEstimateMinutes`, `completedAt` (UTC), `version`, `deletedAt` (UTC soft-delete tombstone), `createdAt`, `updatedAt`.
- Indexes:
  - `{ userId: 1, clientUuid: 1 }` (`unique: true`)
  - `{ userId: 1, deletedAt: 1, status: 1, dueAt: 1 }`
  - `{ userId: 1, deletedAt: 1, category: 1, priority: 1 }`
  - `{ userId: 1, deletedAt: 1, updatedAt: -1 }`

### `work_sessions` (`WorkSessionModel`) — Implemented (Phase 2.1)
- Fields: `clientUuid`, `userId` (`ObjectId` ref `User`), `taskId` (`ObjectId` ref `Task`, nullable), `mode` (`pomodoro | deep_work | stopwatch | manual`), `status` (`active | paused | completed | cancelled`), `pomodoroPhase` (`work | short_break | long_break | null`), `completedWorkIntervals`, `pomodoroConfig`, `plannedDurationSeconds`, `startedAt` (UTC), `currentIntervalStartedAt` (UTC), `pausedAt` (UTC), `accumulatedPausedMs`, `accumulatedActiveSeconds`, `endedAt` (UTC), `actualEffortSeconds`, `completionReason`, `notes`, `version`, `createdAt`, `updatedAt`.
- Indexes:
  - `{ userId: 1, clientUuid: 1 }` (`unique: true`)
  - `{ userId: 1 }` (`unique: true, partialFilterExpression: { status: { $in: ['active', 'paused'] } }`) — guarantees at most one active or paused session per user at the DB level.
  - `{ userId: 1, status: 1, endedAt: -1 }`
  - `{ userId: 1, taskId: 1, status: 1, endedAt: -1 }`

## Planned Collections (Future Phases)
- `availability_rules` & `availability_exceptions` (Phase 2.2)
- `task_events` (P1/P2)
- `reward_events`, `user_worlds`, `user_achievements` (P2, authoritative idempotent progression ledger)
- `sync_operations` (P2)
