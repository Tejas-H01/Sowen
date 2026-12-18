# Data Model

All collections persist timestamps in UTC and enforce ownership via `userId` (`ObjectId` ref `User`).

## Implemented Collections & Indexes

### `users` (`UserModel`)
- Fields: `email` (lowercase, trimmed), `passwordHash` (`select: false`), `displayName`, `timezone` (IANA, default `UTC`), `graphRevision` (integer counter incremented transactionally on dependency graph mutations), `createdAt`, `updatedAt`.
- Indexes: `{ email: 1 }` (`unique: true`).

### `auth_sessions` (`AuthSessionModel`)
- Fields: `userId`, `familyId`, `tokenHash` (`SHA-256`), `status` (`active | rotated | revoked`), `expiresAt`, `revokedAt`, `userAgent`, `createdAt`, `updatedAt`.
- Indexes: `{ tokenHash: 1 }` (`unique: true`), `{ userId: 1, status: 1 }`, `{ familyId: 1 }`, `{ expiresAt: 1 }` (`expireAfterSeconds: 0` TTL).

### `tasks` (`TaskModel`)
- Fields: `clientUuid`, `userId`, `title`, `description`, `priority` (`low | medium | high`), `category` (`Study | Work | Personal | Health | Other`), `status` (`pending | completed`), `dueAt`, `originalEstimateMinutes`, `acceptedAdjustedMinutes`, `estimationFeedbackStatus` (`none | accepted | dismissed`), `revisedRemainingMinutes`, `dependsOnTaskIds` (`ObjectId[]` embedded prerequisites), `completedAt`, `version`, `deletedAt`, `createdAt`, `updatedAt`.
- Indexes:
  - `{ userId: 1, clientUuid: 1 }` (`unique: true`)
  - `{ userId: 1, deletedAt: 1, status: 1, dueAt: 1 }`
  - `{ userId: 1, deletedAt: 1, category: 1, priority: 1 }`
  - `{ userId: 1, deletedAt: 1, updatedAt: -1 }`
  - `{ userId: 1, dependsOnTaskIds: 1, deletedAt: 1 }`

### `work_sessions` (`WorkSessionModel`)
- Fields: `clientUuid`, `userId`, `taskId` (nullable), `mode` (`pomodoro | deep_work | stopwatch | manual`), `status` (`active | paused | completed | cancelled`), `pomodoroPhase`, `completedWorkIntervals`, `pomodoroConfig`, `plannedDurationSeconds`, `startedAt`, `currentIntervalStartedAt`, `pausedAt`, `accumulatedPausedMs`, `accumulatedActiveSeconds`, `endedAt`, `actualEffortSeconds`, `completionReason`, `notes`, `version`, `createdAt`, `updatedAt`.
- Indexes:
  - `{ userId: 1, clientUuid: 1 }` (`unique: true`)
  - `{ userId: 1 }` (`unique: true, partialFilterExpression: { status: { $in: ['active', 'paused'] } }`)
  - `{ userId: 1, status: 1, endedAt: -1 }`
  - `{ userId: 1, taskId: 1, status: 1, endedAt: -1 }`

### `availability_rules` (`AvailabilityRuleModel`)
- Fields: `userId`, `weeklySchedule` (weekdays `0..6` with `{ startTime, endTime }[]` windows), `bufferMinutesPerHour`, `defaultBreakMinutes`, `createdAt`, `updatedAt`.
- Indexes: `{ userId: 1 }` (`unique: true`).

### `availability_exceptions` (`AvailabilityExceptionModel`)
- Fields: `userId`, `dateKey` (`YYYY-MM-DD`), `isUnavailable`, `windows`, `reason`, `createdAt`, `updatedAt`.
- Indexes: `{ userId: 1, dateKey: 1 }` (`unique: true`).

### `planned_blocks` (`PlannedBlockModel`)
- Fields: `clientUuid`, `userId`, `taskId`, `startAt`, `endAt`, `source` (`suggested | manual`), `notes`, `version`, `createdAt`, `updatedAt`.
- Indexes:
  - `{ userId: 1, clientUuid: 1 }` (`unique: true`)
  - `{ userId: 1, startAt: 1, endAt: 1 }`
  - `{ userId: 1, taskId: 1 }`

### `reward_events` (`RewardEventModel`)
- Fields: `userId`, `idempotencyKey`, `sourceType` (`task_completed | focus_completed | deep_work_milestone | achievement`), `sourceId`, `xpAmount`, `description`, `createdAt`, `updatedAt`.
- Indexes: `{ userId: 1, idempotencyKey: 1 }` (`unique: true`), `{ userId: 1, createdAt: -1 }`.

### `user_worlds` (`UserWorldModel`)
- Fields: `userId`, `totalXp`, `level`, `unlockedElementIds`, `productiveDateKeys`, `createdAt`, `updatedAt`.
- Indexes: `{ userId: 1 }` (`unique: true`).

### `user_achievements` (`UserAchievementModel`)
- Fields: `userId`, `achievementId`, `unlockedAt`, `createdAt`, `updatedAt`.
- Indexes: `{ userId: 1, achievementId: 1 }` (`unique: true`).

### `sync_operations` (`SyncOperationModel`)
- Fields: `userId`, `operationId`, `entityClientUuid`, `operationType` (`create | update | complete | reopen | delete`), `resultStatus` (`applied | conflict | rejected`), `message`, `resultingVersion`, `createdAt`, `updatedAt`.
- Indexes: `{ userId: 1, operationId: 1 }` (`unique: true`), `{ userId: 1, createdAt: -1 }`.

> **Design Note:** `task_events` was left as an optional audit collection in early proposals and is superseded for current needs by `tasks` timestamps, `work_sessions`, `reward_events`, and `sync_operations`.
