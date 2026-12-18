import { describe, expect, it } from 'vitest';
import {
  classifyDeadlineCondition,
  computeCountdownState,
  computeDashboardCounts,
  computeFocusElapsedMs,
  computePomodoroNextInterval,
  computeWorkSessionSnapshot,
  getCalendarDateKey,
  getTaskPriorityWeight,
  isValidIanaTimezone,
} from '../src/index.js';

describe('@sowen/domain time and dashboard helpers', () => {
  it('validates IANA timezones deterministically', () => {
    expect(isValidIanaTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidIanaTimezone('America/New_York')).toBe(true);
    expect(isValidIanaTimezone('')).toBe(false);
    expect(isValidIanaTimezone('Invalid/Zone')).toBe(false);
  });

  it('computes calendar date keys in the user timezone across UTC day boundaries', () => {
    const utcInstant = new Date('2026-12-18T20:00:00.000Z');
    expect(getCalendarDateKey(utcInstant, 'UTC')).toBe('2026-12-18');
    expect(getCalendarDateKey(utcInstant, 'Asia/Kolkata')).toBe('2026-12-19');
  });

  it('classifies overdue, today, upcoming, and completed tasks cleanly', () => {
    const now = new Date('2026-12-18T12:00:00.000Z');
    const tz = 'Asia/Kolkata';

    expect(
      classifyDeadlineCondition(new Date('2026-12-18T11:59:00.000Z'), 'pending', tz, now),
    ).toBe('overdue');

    expect(
      classifyDeadlineCondition(new Date('2026-12-18T16:00:00.000Z'), 'pending', tz, now),
    ).toBe('today');

    expect(
      classifyDeadlineCondition(new Date('2026-12-18T19:00:00.000Z'), 'pending', tz, now),
    ).toBe('upcoming');

    expect(
      classifyDeadlineCondition(new Date('2026-12-18T10:00:00.000Z'), 'completed', tz, now),
    ).toBe('none');
  });

  it('computes timezone-aware dashboard counts without double-counting completed tasks', () => {
    const now = new Date('2026-12-18T18:00:00.000Z');
    const tz = 'Asia/Kolkata';

    const counts = computeDashboardCounts(
      [
        { dueAt: new Date('2026-12-18T17:00:00.000Z'), status: 'pending' },
        { dueAt: new Date('2026-12-18T18:20:00.000Z'), status: 'pending' },
        { dueAt: new Date('2026-12-18T19:00:00.000Z'), status: 'pending' },
        { dueAt: null, status: 'pending' },
        { dueAt: new Date('2026-12-17T10:00:00.000Z'), status: 'completed' },
      ],
      tz,
      now,
    );

    expect(counts).toEqual({
      pending: 4,
      completed: 1,
      overdue: 1,
      dueToday: 1,
      upcoming: 1,
    });
    expect(getTaskPriorityWeight('high')).toBeGreaterThan(getTaskPriorityWeight('medium'));
    expect(getTaskPriorityWeight('medium')).toBeGreaterThan(getTaskPriorityWeight('low'));
  });
});

describe('@sowen/domain focus timestamp math', () => {
  it('computes active elapsed time across multiple pause and resume cycles', () => {
    const startedAt = new Date('2026-12-18T10:00:00.000Z');
    // Pause 1: 10:10 -> 10:15 (5 min), Pause 2: 10:25 -> 10:28 (3 min) => 8 min paused
    const accumulatedPausedMs = (5 + 3) * 60 * 1000;
    const now = new Date('2026-12-18T10:38:00.000Z');

    expect(
      computeFocusElapsedMs({
        startedAt,
        pausedAt: null,
        accumulatedPausedMs,
        now,
      }),
    ).toBe(30 * 60 * 1000);
  });

  it('freezes elapsed duration while paused and clamps negative clock skew to zero', () => {
    const startedAt = new Date('2026-12-18T10:00:00.000Z');
    const pausedAt = new Date('2026-12-18T10:15:00.000Z');
    const laterNow = new Date('2026-12-18T10:45:00.000Z');

    expect(
      computeFocusElapsedMs({
        startedAt,
        pausedAt,
        accumulatedPausedMs: 0,
        now: laterNow,
      }),
    ).toBe(15 * 60 * 1000);

    expect(
      computeFocusElapsedMs({
        startedAt,
        pausedAt: null,
        accumulatedPausedMs: 0,
        now: new Date('2026-12-18T09:59:00.000Z'),
      }),
    ).toBe(0);
  });

  it('caps countdown effort at planned duration when browser is inactive past expiration', () => {
    const startedAt = new Date('2026-12-18T10:00:00.000Z');
    const farFutureNow = new Date('2026-12-18T12:00:00.000Z');

    const countdown = computeCountdownState({
      startedAt,
      pausedAt: null,
      accumulatedPausedMs: 0,
      plannedDurationSeconds: 25 * 60,
      now: farFutureNow,
    });

    expect(countdown.isComplete).toBe(true);
    expect(countdown.elapsedSeconds).toBe(25 * 60);
    expect(countdown.remainingSeconds).toBe(0);

    const snapshot = computeWorkSessionSnapshot(
      {
        mode: 'deep_work',
        status: 'active',
        pomodoroPhase: null,
        completedWorkIntervals: 0,
        plannedDurationSeconds: 60 * 60,
        currentIntervalStartedAt: startedAt,
        pausedAt: null,
        accumulatedPausedMs: 0,
        accumulatedActiveSeconds: 0,
        actualEffortSeconds: 0,
      },
      farFutureNow,
    );

    expect(snapshot.isIntervalComplete).toBe(true);
    expect(snapshot.remainingSeconds).toBe(0);
    expect(snapshot.authoritativeEffortSeconds).toBe(60 * 60);
  });

  it('tracks open-ended stopwatch sessions deterministically across simulated refresh', () => {
    const startedAt = new Date('2026-12-18T09:00:00.000Z');
    const refreshNow = new Date('2026-12-18T09:42:15.000Z');

    const snapshot = computeWorkSessionSnapshot(
      {
        mode: 'stopwatch',
        status: 'active',
        pomodoroPhase: null,
        completedWorkIntervals: 0,
        plannedDurationSeconds: null,
        currentIntervalStartedAt: startedAt,
        pausedAt: null,
        accumulatedPausedMs: 2 * 60 * 1000,
        accumulatedActiveSeconds: 0,
        actualEffortSeconds: 0,
      },
      refreshNow,
    );

    expect(snapshot.remainingSeconds).toBeNull();
    expect(snapshot.isIntervalComplete).toBe(false);
    expect(snapshot.elapsedSeconds).toBe(40 * 60 + 15);
    expect(snapshot.authoritativeEffortSeconds).toBe(40 * 60 + 15);
  });

  it('excludes Pomodoro break time from actual effort and triggers long break after 4th interval', () => {
    const config = {
      workDurationMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      intervalsBeforeLongBreak: 4,
    };

    // Completing 1st work interval -> short break
    const afterWork1 = computePomodoroNextInterval(
      {
        pomodoroPhase: 'work',
        completedWorkIntervals: 0,
        accumulatedActiveSeconds: 0,
        currentIntervalStartedAt: new Date('2026-12-18T10:00:00.000Z'),
        pausedAt: null,
        accumulatedPausedMs: 0,
        config,
      },
      new Date('2026-12-18T10:35:00.000Z'), // capped at 25m
    );

    expect(afterWork1).toEqual({
      nextPhase: 'short_break',
      nextPlannedDurationSeconds: 5 * 60,
      nextCompletedWorkIntervals: 1,
      nextAccumulatedActiveSeconds: 25 * 60,
    });

    // During short break, authoritative effort remains 25m even after 4m of break elapsed
    const duringBreak = computeWorkSessionSnapshot(
      {
        mode: 'pomodoro',
        status: 'active',
        pomodoroPhase: 'short_break',
        completedWorkIntervals: 1,
        plannedDurationSeconds: 5 * 60,
        currentIntervalStartedAt: new Date('2026-12-18T10:35:00.000Z'),
        pausedAt: null,
        accumulatedPausedMs: 0,
        accumulatedActiveSeconds: 25 * 60,
        actualEffortSeconds: 0,
      },
      new Date('2026-12-18T10:39:00.000Z'),
    );

    expect(duringBreak.remainingSeconds).toBe(60);
    expect(duringBreak.authoritativeEffortSeconds).toBe(25 * 60);

    // Transitioning back from break to work preserves accumulatedActiveSeconds without adding break time
    const backToWork = computePomodoroNextInterval(
      {
        pomodoroPhase: 'short_break',
        completedWorkIntervals: 1,
        accumulatedActiveSeconds: 25 * 60,
        currentIntervalStartedAt: new Date('2026-12-18T10:35:00.000Z'),
        pausedAt: null,
        accumulatedPausedMs: 0,
        config,
      },
      new Date('2026-12-18T10:40:00.000Z'),
    );

    expect(backToWork).toEqual({
      nextPhase: 'work',
      nextPlannedDurationSeconds: 25 * 60,
      nextCompletedWorkIntervals: 1,
      nextAccumulatedActiveSeconds: 25 * 60,
    });

    // Completing 4th work interval -> long break
    const afterWork4 = computePomodoroNextInterval(
      {
        pomodoroPhase: 'work',
        completedWorkIntervals: 3,
        accumulatedActiveSeconds: 75 * 60,
        currentIntervalStartedAt: new Date('2026-12-18T12:00:00.000Z'),
        pausedAt: null,
        accumulatedPausedMs: 0,
        config,
      },
      new Date('2026-12-18T12:25:00.000Z'),
    );

    expect(afterWork4).toEqual({
      nextPhase: 'long_break',
      nextPlannedDurationSeconds: 15 * 60,
      nextCompletedWorkIntervals: 4,
      nextAccumulatedActiveSeconds: 100 * 60,
    });
  });
});
