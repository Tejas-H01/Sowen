import { describe, expect, it } from 'vitest';
import {
  classifyDeadlineCondition,
  computeDashboardCounts,
  computeFocusElapsedMs,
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
    // 2026-12-18 20:00:00Z is already 2026-12-19 01:30:00 in Asia/Kolkata (+05:30)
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

    // 2026-12-18T19:00:00Z is 2026-12-19T00:30:00 in Asia/Kolkata
    expect(
      classifyDeadlineCondition(new Date('2026-12-18T19:00:00.000Z'), 'pending', tz, now),
    ).toBe('upcoming');

    expect(
      classifyDeadlineCondition(new Date('2026-12-18T10:00:00.000Z'), 'completed', tz, now),
    ).toBe('none');
  });

  it('computes timezone-aware dashboard counts without double-counting completed tasks', () => {
    const now = new Date('2026-12-18T18:00:00.000Z'); // 23:30 IST on 2026-12-18
    const tz = 'Asia/Kolkata';

    const counts = computeDashboardCounts(
      [
        { dueAt: new Date('2026-12-18T17:00:00.000Z'), status: 'pending' }, // overdue
        { dueAt: new Date('2026-12-18T18:20:00.000Z'), status: 'pending' }, // today (23:50 IST)
        { dueAt: new Date('2026-12-18T19:00:00.000Z'), status: 'pending' }, // upcoming (00:30 IST Dec 19)
        { dueAt: null, status: 'pending' }, // pending without deadline
        { dueAt: new Date('2026-12-17T10:00:00.000Z'), status: 'completed' }, // completed (not overdue)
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
  it('computes active elapsed time subtracting accumulated pause duration', () => {
    const startedAt = new Date('2026-12-18T10:00:00.000Z');
    const now = new Date('2026-12-18T10:30:00.000Z');

    expect(
      computeFocusElapsedMs({
        startedAt,
        pausedAt: null,
        accumulatedPausedMs: 5 * 60 * 1000,
        now,
      }),
    ).toBe(25 * 60 * 1000);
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
});
