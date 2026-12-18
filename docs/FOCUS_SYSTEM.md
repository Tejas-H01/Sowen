# Focus System Design

## Status
- **Implemented (Phase 2.1):**
  - Pure deterministic timestamp calculations in `@sowen/domain` ([focusMath.ts](file:///E:/Sowen/packages/domain/src/focusMath.ts)).
  - `work_sessions` MongoDB collection with partial unique active/paused session index.
  - Full `/api/v1/focus-sessions/*` REST API with atomic version checks, idempotent finish/cancel, and task ownership checks.
  - Dedicated Focus workspace UI (`/focus`), compact active-session sidebar banner, `Focus` quick-start button on pending task cards, and authoritative task actual-effort display.
- **Planned (Phase 2.2+):**
  - Feeding completed `work_sessions` effort into the deterministic Estimation Engine and Insights visualizations.

## Architectural Rules
- **Four Modes:** Pomodoro (configurable durations, explicit work/break transitions, long break after 4 work intervals, break time excluded from effort), Deep Work (configurable capped countdown), Stopwatch (open-ended), and Manual Effort (validates duration and rejects future timestamps).
- **Timestamp Source of Truth:** Persist `startedAt`, `currentIntervalStartedAt`, `pausedAt`, `accumulatedPausedMs`, and `accumulatedActiveSeconds` in UTC. Frontend `setInterval` triggers display re-renders only.
- **Countdown Capping:** Countdown effort caps at `plannedDurationSeconds` unless the user explicitly transitions to another work interval.
- **Authoritative Effort & Separation of Concerns:** `work_sessions` records (`status: 'completed'`) are the authoritative source of actual effort. Completing a focus session never automatically marks a linked task as completed, and estimated, actual, and remaining effort remain distinct.
