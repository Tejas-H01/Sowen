# Focus System Design

## Status
- **Implemented (Phase 1.1):** Pure timestamp-based `computeFocusElapsedMs` helper in `@sowen/domain`.
- **Planned (Phase 2):** Full Focus workspace UI, `work_sessions` persistence, and manual effort logging.

## Architectural Rules
- **Modes:** Configurable Pomodoro, Deep Work, open-ended Stopwatch, and manual effort entry.
- **Authoritative Effort:** `work_sessions` records are the authoritative source of actual effort feeding the Estimation Engine and Insights.
- **Timestamp Source of Truth:** Persist `startedAt`, `pausedAt`, and `accumulatedPausedMs` in UTC rather than relying on `setInterval` tick counts; restores accurately across browser refreshes.
- **Separation of Concerns:** Completing a focus session logs effort only and **never** automatically marks the linked task as completed.
- **Elapsed vs. Remaining:** Elapsed session effort reduces/updates actual effort; remaining effort stays independently tracked.
