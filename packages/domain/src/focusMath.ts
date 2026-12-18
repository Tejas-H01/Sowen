export type WorkSessionMode = 'pomodoro' | 'deep_work' | 'stopwatch' | 'manual';
export type WorkSessionStatus = 'active' | 'paused' | 'completed' | 'cancelled';
export type PomodoroPhase = 'work' | 'short_break' | 'long_break';

export interface FocusElapsedInput {
  startedAt: Date;
  pausedAt: Date | null;
  accumulatedPausedMs: number;
  now: Date;
}

/**
 * Computes authoritative elapsed active duration in milliseconds using timestamps.
 * Never depends on interval tick counters as the source of truth.
 */
export function computeFocusElapsedMs(input: FocusElapsedInput): number {
  const effectiveEndMs = input.pausedAt ? input.pausedAt.getTime() : input.now.getTime();
  const rawElapsedMs = effectiveEndMs - input.startedAt.getTime() - input.accumulatedPausedMs;
  return Math.max(0, rawElapsedMs);
}

export interface CountdownComputationInput {
  startedAt: Date;
  pausedAt: Date | null;
  accumulatedPausedMs: number;
  plannedDurationSeconds: number;
  now: Date;
}

export interface CountdownComputationResult {
  rawElapsedMs: number;
  cappedElapsedMs: number;
  remainingMs: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  isComplete: boolean;
}

/**
 * Computes capped countdown progress from UTC timestamps and explicit `now`.
 */
export function computeCountdownState(
  input: CountdownComputationInput,
): CountdownComputationResult {
  const plannedMs = Math.max(0, input.plannedDurationSeconds * 1000);
  const rawElapsedMs = computeFocusElapsedMs({
    startedAt: input.startedAt,
    pausedAt: input.pausedAt,
    accumulatedPausedMs: input.accumulatedPausedMs,
    now: input.now,
  });
  const cappedElapsedMs = Math.min(plannedMs, rawElapsedMs);
  const remainingMs = Math.max(0, plannedMs - cappedElapsedMs);

  return {
    rawElapsedMs,
    cappedElapsedMs,
    remainingMs,
    elapsedSeconds: Math.floor(cappedElapsedMs / 1000),
    remainingSeconds: Math.ceil(remainingMs / 1000),
    isComplete: plannedMs > 0 && rawElapsedMs >= plannedMs,
  };
}

export interface WorkSessionSnapshotInput {
  mode: WorkSessionMode;
  status: WorkSessionStatus;
  pomodoroPhase: PomodoroPhase | null;
  completedWorkIntervals: number;
  plannedDurationSeconds: number | null;
  currentIntervalStartedAt: Date;
  pausedAt: Date | null;
  accumulatedPausedMs: number;
  accumulatedActiveSeconds: number;
  actualEffortSeconds: number;
}

export interface WorkSessionSnapshot {
  elapsedSeconds: number;
  remainingSeconds: number | null;
  isIntervalComplete: boolean;
  authoritativeEffortSeconds: number;
}

/**
 * Reconstructs deterministic timer display and authoritative effort from persisted timestamps.
 * Break intervals never contribute to authoritative effort.
 */
export function computeWorkSessionSnapshot(
  session: WorkSessionSnapshotInput,
  now: Date,
): WorkSessionSnapshot {
  if (session.status === 'completed') {
    return {
      elapsedSeconds: session.actualEffortSeconds,
      remainingSeconds: session.plannedDurationSeconds !== null ? 0 : null,
      isIntervalComplete: true,
      authoritativeEffortSeconds: session.actualEffortSeconds,
    };
  }

  if (session.status === 'cancelled') {
    return {
      elapsedSeconds: 0,
      remainingSeconds: session.plannedDurationSeconds,
      isIntervalComplete: false,
      authoritativeEffortSeconds: 0,
    };
  }

  if (session.mode === 'stopwatch') {
    const elapsedMs = computeFocusElapsedMs({
      startedAt: session.currentIntervalStartedAt,
      pausedAt: session.pausedAt,
      accumulatedPausedMs: session.accumulatedPausedMs,
      now,
    });
    const elapsedSeconds = Math.floor(elapsedMs / 1000);
    return {
      elapsedSeconds,
      remainingSeconds: null,
      isIntervalComplete: false,
      authoritativeEffortSeconds: session.accumulatedActiveSeconds + elapsedSeconds,
    };
  }

  const plannedSeconds = session.plannedDurationSeconds ?? 0;
  const countdown = computeCountdownState({
    startedAt: session.currentIntervalStartedAt,
    pausedAt: session.pausedAt,
    accumulatedPausedMs: session.accumulatedPausedMs,
    plannedDurationSeconds: plannedSeconds,
    now,
  });

  const isBreakPhase = session.mode === 'pomodoro' && session.pomodoroPhase !== 'work';
  const currentWorkSeconds = isBreakPhase ? 0 : countdown.elapsedSeconds;

  return {
    elapsedSeconds: countdown.elapsedSeconds,
    remainingSeconds: countdown.remainingSeconds,
    isIntervalComplete: countdown.isComplete,
    authoritativeEffortSeconds: session.accumulatedActiveSeconds + currentWorkSeconds,
  };
}

export interface PomodoroConfigValues {
  workDurationMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  intervalsBeforeLongBreak: number;
}

export interface PomodoroAdvanceInput {
  pomodoroPhase: PomodoroPhase;
  completedWorkIntervals: number;
  accumulatedActiveSeconds: number;
  currentIntervalStartedAt: Date;
  pausedAt: Date | null;
  accumulatedPausedMs: number;
  config: PomodoroConfigValues;
}

export interface PomodoroAdvanceResult {
  nextPhase: PomodoroPhase;
  nextPlannedDurationSeconds: number;
  nextCompletedWorkIntervals: number;
  nextAccumulatedActiveSeconds: number;
}

/**
 * Transitions explicitly between Pomodoro work and break intervals.
 * Commits capped work interval seconds into accumulated effort while excluding break duration.
 */
export function computePomodoroNextInterval(
  input: PomodoroAdvanceInput,
  now: Date,
): PomodoroAdvanceResult {
  if (input.pomodoroPhase === 'work') {
    const workCountdown = computeCountdownState({
      startedAt: input.currentIntervalStartedAt,
      pausedAt: input.pausedAt,
      accumulatedPausedMs: input.accumulatedPausedMs,
      plannedDurationSeconds: input.config.workDurationMinutes * 60,
      now,
    });

    const nextCompletedWorkIntervals = input.completedWorkIntervals + 1;
    const isLongBreak =
      nextCompletedWorkIntervals % input.config.intervalsBeforeLongBreak === 0;
    const nextPhase: PomodoroPhase = isLongBreak ? 'long_break' : 'short_break';
    const nextBreakMinutes = isLongBreak
      ? input.config.longBreakMinutes
      : input.config.shortBreakMinutes;

    return {
      nextPhase,
      nextPlannedDurationSeconds: nextBreakMinutes * 60,
      nextCompletedWorkIntervals,
      nextAccumulatedActiveSeconds:
        input.accumulatedActiveSeconds + workCountdown.elapsedSeconds,
    };
  }

  return {
    nextPhase: 'work',
    nextPlannedDurationSeconds: input.config.workDurationMinutes * 60,
    nextCompletedWorkIntervals: input.completedWorkIntervals,
    nextAccumulatedActiveSeconds: input.accumulatedActiveSeconds,
  };
}
