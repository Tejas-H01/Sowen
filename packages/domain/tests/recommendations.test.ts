import { describe, expect, it } from 'vitest';
import {
  generateSuggestedSchedule,
  rankTaskRecommendations,
} from '../src/index.js';

describe('@sowen/domain recommendation and scheduling engine', () => {
  const now = new Date('2026-12-18T08:00:00.000Z');
  const slots = [
    {
      dateKey: '2026-12-18',
      startAt: new Date('2026-12-18T09:00:00.000Z'),
      endAt: new Date('2026-12-18T12:00:00.000Z'),
      rawMinutes: 180,
      effectiveMinutes: 180,
    },
  ];

  it('excludes completed and blocked tasks, ranks deterministically, and explains recommendations', () => {
    const recs = rankTaskRecommendations(
      [
        {
          id: 'done',
          title: 'Completed task',
          category: 'Work',
          priority: 'high',
          status: 'completed',
          dueAt: new Date('2026-12-18T09:00:00.000Z'),
          remainingEffortMinutes: 0,
          effectiveEstimateMinutes: 30,
          actualEffortMinutes: 30,
          isBlocked: false,
          downstreamCount: 2,
          dependsOnTaskIds: [],
        },
        {
          id: 'blocked',
          title: 'Blocked task',
          category: 'Work',
          priority: 'high',
          status: 'pending',
          dueAt: new Date('2026-12-18T09:00:00.000Z'),
          remainingEffortMinutes: 30,
          effectiveEstimateMinutes: 30,
          actualEffortMinutes: 0,
          isBlocked: true,
          downstreamCount: 0,
          dependsOnTaskIds: ['urgent-unblocker'],
        },
        {
          id: 'urgent-unblocker',
          title: 'Urgent unblocker',
          category: 'Work',
          priority: 'high',
          status: 'pending',
          dueAt: new Date('2026-12-18T18:00:00.000Z'),
          remainingEffortMinutes: 45,
          effectiveEstimateMinutes: 45,
          actualEffortMinutes: 0,
          isBlocked: false,
          downstreamCount: 3,
          dependsOnTaskIds: [],
        },
        {
          id: 'low-later',
          title: 'Low priority later',
          category: 'Personal',
          priority: 'low',
          status: 'pending',
          dueAt: new Date('2026-12-25T18:00:00.000Z'),
          remainingEffortMinutes: 60,
          effectiveEstimateMinutes: 60,
          actualEffortMinutes: 0,
          isBlocked: false,
          downstreamCount: 0,
          dependsOnTaskIds: [],
        },
      ],
      slots,
      now,
    );

    expect(recs.map((r) => r.taskId)).toEqual(['urgent-unblocker', 'low-later']);
    expect(recs[0]?.reasons).toContain('Due within the next 24 hours');
    expect(recs[0]?.reasons).toContain('Completing this unblocks 3 downstream tasks');
    expect(recs[0]?.totalScore).toBeGreaterThan(recs[1]?.totalScore ?? 0);
  });

  it('generates non-overlapping suggested work blocks respecting breaks', () => {
    const tasks = [
      {
        id: 't1',
        title: 'Task 1',
        category: 'Study',
        priority: 'high' as const,
        status: 'pending' as const,
        dueAt: new Date('2026-12-18T18:00:00.000Z'),
        remainingEffortMinutes: 60,
        effectiveEstimateMinutes: 60,
        actualEffortMinutes: 0,
        isBlocked: false,
        downstreamCount: 0,
        dependsOnTaskIds: [],
      },
      {
        id: 't2',
        title: 'Task 2',
        category: 'Study',
        priority: 'medium' as const,
        status: 'pending' as const,
        dueAt: new Date('2026-12-19T18:00:00.000Z'),
        remainingEffortMinutes: 45,
        effectiveEstimateMinutes: 45,
        actualEffortMinutes: 0,
        isBlocked: false,
        downstreamCount: 0,
        dependsOnTaskIds: [],
      },
    ];

    const recs = rankTaskRecommendations(tasks, slots, now);
    const schedule = generateSuggestedSchedule(tasks, recs, slots, 10);

    expect(schedule.suggestedBlocks).toHaveLength(2);
    expect(schedule.suggestedBlocks[0]).toMatchObject({
      taskId: 't1',
      startAt: '2026-12-18T09:00:00.000Z',
      endAt: '2026-12-18T10:00:00.000Z',
      durationMinutes: 60,
    });
    // 10m break before Task 2 starts at 10:10Z
    expect(schedule.suggestedBlocks[1]).toMatchObject({
      taskId: 't2',
      startAt: '2026-12-18T10:10:00.000Z',
      endAt: '2026-12-18T10:55:00.000Z',
      durationMinutes: 45,
    });
    expect(schedule.unscheduledTaskIds).toHaveLength(0);
  });
});
