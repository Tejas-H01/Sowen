import { describe, expect, it } from 'vitest';
import { computeProductivityInsights, escapeCsvCell } from '../src/index.js';

describe('@sowen/domain insights and CSV safety', () => {
  it('neutralizes CSV formula injection prefixes safely', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell('+1234')).toBe('"\'+1234"');
    expect(escapeCsvCell('-SUM(A1)')).toBe('"\'-SUM(A1)"');
    expect(escapeCsvCell('@evil')).toBe('"\'@evil"');
    expect(escapeCsvCell('Normal title')).toBe('"Normal title"');
  });

  it('aggregates timer vs manual effort in user timezone and flags insufficient estimation samples', () => {
    const now = new Date('2026-12-18T18:00:00.000Z'); // 23:30 IST on Dec 18
    const insights = computeProductivityInsights(
      [
        {
          id: 't1',
          title: 'Write specs',
          category: 'Work',
          status: 'completed',
          dueAt: new Date('2026-12-18T12:00:00.000Z'),
          completedAt: new Date('2026-12-18T15:00:00.000Z'), // late
          originalEstimateMinutes: 30,
        },
      ],
      [
        {
          id: 's1',
          taskId: 't1',
          mode: 'pomodoro',
          status: 'completed',
          endedAt: new Date('2026-12-18T14:30:00.000Z'),
          actualEffortSeconds: 25 * 60,
        },
        {
          id: 's2',
          taskId: 't1',
          mode: 'manual',
          status: 'completed',
          endedAt: new Date('2026-12-18T14:50:00.000Z'),
          actualEffortSeconds: 20 * 60,
        },
      ],
      'Asia/Kolkata',
      now,
      7,
    );

    expect(insights.totalTimerSeconds).toBe(25 * 60);
    expect(insights.totalManualSeconds).toBe(20 * 60);
    expect(insights.completedTasksInRange).toBe(1);
    expect(insights.completedLateInRange).toBe(1);
    expect(insights.estimationAccuracy.insufficientData).toBe(true);
    expect(insights.estimationAccuracy.medianActualToEstimatedRatio).toBeNull();
  });
});
