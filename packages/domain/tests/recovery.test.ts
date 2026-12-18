import { describe, expect, it } from 'vitest';
import { analyzeOverdueRecovery } from '../src/index.js';

describe('@sowen/domain overdue recovery engine', () => {
  const now = new Date('2026-12-18T12:00:00.000Z');
  const slots = [
    {
      dateKey: '2026-12-19',
      startAt: new Date('2026-12-19T09:00:00.000Z'),
      endAt: new Date('2026-12-19T12:00:00.000Z'),
      rawMinutes: 180,
      effectiveMinutes: 180,
    },
  ];

  it('detects overdue commitments and generates approval-gated recovery suggestions', () => {
    const report = analyzeOverdueRecovery(
      [
        {
          id: 't1',
          title: 'Large overdue report',
          priority: 'low',
          status: 'pending',
          dueAt: new Date('2026-12-17T12:00:00.000Z'),
          remainingEffortMinutes: 120,
          isOverEstimate: false,
          isBlocked: false,
          blockingReasons: [],
          version: 1,
        },
        {
          id: 't2',
          title: 'Blocked overdue task',
          priority: 'high',
          status: 'pending',
          dueAt: new Date('2026-12-18T08:00:00.000Z'),
          remainingEffortMinutes: 30,
          isOverEstimate: false,
          isBlocked: true,
          blockingReasons: ['Waiting on "Prep"'],
          version: 1,
        },
      ],
      slots,
      now,
    );

    expect(report.overdueCount).toBe(2);
    expect(report.blockedOverdueCount).toBe(1);
    expect(report.totalBacklogMinutes).toBe(150);

    const t1Suggestions = report.items.find((i) => i.taskId === 't1')?.suggestions ?? [];
    expect(t1Suggestions.every((s) => s.requiresApproval)).toBe(true);
    expect(t1Suggestions.some((s) => s.kind === 'reschedule')).toBe(true);
    expect(t1Suggestions.some((s) => s.kind === 'split')).toBe(true);
    expect(t1Suggestions.some((s) => s.kind === 'reprioritize')).toBe(true);

    const t2Suggestions = report.items.find((i) => i.taskId === 't2')?.suggestions ?? [];
    expect(t2Suggestions.some((s) => s.kind === 'resolve_prerequisite')).toBe(true);
  });
});
