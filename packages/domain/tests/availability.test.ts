import { describe, expect, it } from 'vitest';
import {
  evaluateWorkloadFeasibility,
  expandAvailableSlots,
  validateNonOverlappingWindows,
  zonedDateTimeToUtc,
} from '../src/index.js';

describe('@sowen/domain availability and feasibility', () => {
  it('rejects overlapping or inverted daily availability windows', () => {
    expect(
      validateNonOverlappingWindows([
        { startTime: '09:00', endTime: '12:00' },
        { startTime: '11:30', endTime: '14:00' },
      ]).valid,
    ).toBe(false);

    expect(
      validateNonOverlappingWindows([
        { startTime: '14:00', endTime: '12:00' },
      ]).valid,
    ).toBe(false);

    expect(
      validateNonOverlappingWindows([
        { startTime: '09:00', endTime: '12:00' },
        { startTime: '12:00', endTime: '15:00' },
      ]).valid,
    ).toBe(true);
  });

  it('expands timezone-aware slots, honors unavailable exceptions, and subtracts occupied blocks', () => {
    // 2026-12-18 is Friday (weekday 5) in Asia/Kolkata
    const now = new Date('2026-12-18T00:00:00.000Z'); // 05:30 IST
    const policy = {
      weeklySchedule: [
        { weekday: 5, windows: [{ startTime: '09:00', endTime: '12:00' }] },
        { weekday: 6, windows: [{ startTime: '10:00', endTime: '12:00' }] },
      ],
      bufferMinutesPerHour: 0,
      defaultBreakMinutes: 5,
    };

    const exceptions = [
      // Mark Saturday Dec 19 unavailable
      { dateKey: '2026-12-19', isUnavailable: true, windows: [] },
    ];

    // Occupy 10:00-11:00 IST on Friday Dec 18
    const occStart = zonedDateTimeToUtc('2026-12-18', 10 * 60, 'Asia/Kolkata');
    const occEnd = zonedDateTimeToUtc('2026-12-18', 11 * 60, 'Asia/Kolkata');

    const slots = expandAvailableSlots(
      policy,
      exceptions,
      [{ startAt: occStart, endAt: occEnd }],
      'Asia/Kolkata',
      now,
      2,
    );

    expect(slots).toHaveLength(2);
    expect(slots[0]?.rawMinutes).toBe(60); // 09:00-10:00 IST
    expect(slots[1]?.rawMinutes).toBe(60); // 11:00-12:00 IST
  });

  it('allocates capacity without double-counting overlapping deadlines and flags overloaded/unestimated/blocked tasks', () => {
    const now = new Date('2026-12-18T08:00:00.000Z');
    const slots = [
      {
        dateKey: '2026-12-18',
        startAt: new Date('2026-12-18T09:00:00.000Z'),
        endAt: new Date('2026-12-18T11:00:00.000Z'), // 120m total before 12:00Z
        rawMinutes: 120,
        effectiveMinutes: 120,
      },
    ];

    const report = evaluateWorkloadFeasibility(
      [
        {
          id: 't1',
          title: 'Prereq task',
          priority: 'high',
          status: 'pending',
          dueAt: new Date('2026-12-18T12:00:00.000Z'),
          remainingEffortMinutes: 90,
          isBlocked: false,
          blockingReasons: [],
          dependsOnTaskIds: [],
        },
        {
          id: 't2',
          title: 'Competing deadline task',
          priority: 'medium',
          status: 'pending',
          dueAt: new Date('2026-12-18T12:00:00.000Z'),
          remainingEffortMinutes: 90, // Only 30m remains before 12:00Z!
          isBlocked: false,
          blockingReasons: [],
          dependsOnTaskIds: [],
        },
        {
          id: 't3',
          title: 'Blocked downstream',
          priority: 'high',
          status: 'pending',
          dueAt: new Date('2026-12-19T12:00:00.000Z'),
          remainingEffortMinutes: 30,
          isBlocked: true,
          blockingReasons: ['Waiting on "Prereq task"'],
          dependsOnTaskIds: ['t1'],
        },
        {
          id: 't4',
          title: 'Unestimated task',
          priority: 'low',
          status: 'pending',
          dueAt: null,
          remainingEffortMinutes: null,
          isBlocked: false,
          blockingReasons: [],
          dependsOnTaskIds: [],
        },
      ],
      slots,
      0,
      now,
      2,
    );

    expect(report.totalAvailableMinutes).toBe(120);
    expect(report.overloadedTaskCount).toBe(1);
    expect(report.blockedTaskCount).toBe(1);
    expect(report.unestimatedTaskCount).toBe(1);
    expect(report.overallStatus).toBe('overloaded');

    const t2Eval = report.taskEvaluations.find((e) => e.taskId === 't2');
    expect(t2Eval?.feasibilityStatus).toBe('overloaded');
    expect(t2Eval?.allocatedMinutes).toBe(30);
    expect(t2Eval?.unscheduledMinutes).toBe(60);
  });
});
