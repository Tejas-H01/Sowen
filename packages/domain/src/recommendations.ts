import type { AvailableTimeSlot, FeasibilityTaskStatus } from './availability.js';
import { getTaskPriorityWeight, type TaskPriorityLevel } from './time.js';

export const RECOMMENDATION_WEIGHTS = {
  deadlineUrgency: 0.30,
  priority: 0.20,
  downstreamImpact: 0.20,
  windowFit: 0.15,
  deadlineRisk: 0.10,
  existingProgress: 0.05,
} as const;

export interface RecommendationTaskInput {
  id: string;
  title: string;
  category: string;
  priority: TaskPriorityLevel;
  status: 'pending' | 'completed';
  dueAt: Date | null;
  remainingEffortMinutes: number | null;
  effectiveEstimateMinutes: number | null;
  actualEffortMinutes: number;
  isBlocked: boolean;
  downstreamCount: number;
  dependsOnTaskIds: readonly string[];
  feasibilityStatus?: FeasibilityTaskStatus;
}

export interface RecommendationScoreBreakdown {
  deadlineUrgency: number;
  priority: number;
  downstreamImpact: number;
  windowFit: number;
  deadlineRisk: number;
  existingProgress: number;
}

export interface TaskRecommendation {
  taskId: string;
  title: string;
  category: string;
  priority: TaskPriorityLevel;
  dueAt: string | null;
  remainingEffortMinutes: number | null;
  totalScore: number;
  scoreBreakdown: RecommendationScoreBreakdown;
  reasons: string[];
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * Ranks actionable pending tasks using normalized deterministic heuristic scoring.
 * Excludes completed and blocked tasks; provides plain-language explanations and tie-breaking.
 */
export function rankTaskRecommendations(
  tasks: readonly RecommendationTaskInput[],
  availableSlots: readonly AvailableTimeSlot[],
  now: Date,
): TaskRecommendation[] {
  const actionable = tasks.filter((t) => t.status === 'pending' && !t.isBlocked);
  const nextSlot = availableSlots.find((s) => s.effectiveMinutes > 0) ?? null;

  const scored = actionable.map((task): TaskRecommendation => {
    const reasons: string[] = [];

    // 1. Deadline urgency (0..1)
    let deadlineUrgency = 0.15;
    if (task.dueAt) {
      const hoursUntilDue = (task.dueAt.getTime() - now.getTime()) / (60 * 60_000);
      if (hoursUntilDue <= 0) {
        deadlineUrgency = 1.0;
        reasons.push('Overdue commitment requiring attention');
      } else if (hoursUntilDue <= 24) {
        deadlineUrgency = 0.9;
        reasons.push('Due within the next 24 hours');
      } else if (hoursUntilDue <= 72) {
        deadlineUrgency = 0.65;
        reasons.push('Due within the next 3 days');
      } else if (hoursUntilDue <= 168) {
        deadlineUrgency = 0.4;
      } else {
        deadlineUrgency = 0.2;
      }
    }

    // 2. Priority (0..1)
    const priority =
      task.priority === 'high' ? 1.0 : task.priority === 'medium' ? 0.6 : 0.25;
    if (task.priority === 'high') {
      reasons.push('High priority task');
    }

    // 3. Downstream dependency impact (0..1)
    const downstreamImpact = Math.min(1, task.downstreamCount / 4);
    if (task.downstreamCount > 0) {
      reasons.push(
        `Completing this unblocks ${task.downstreamCount} downstream task${task.downstreamCount === 1 ? '' : 's'}`,
      );
    }

    // 4. Window fit (0..1)
    let windowFit = 0.4;
    if (nextSlot && task.remainingEffortMinutes !== null && task.remainingEffortMinutes > 0) {
      if (task.remainingEffortMinutes <= nextSlot.effectiveMinutes) {
        windowFit = 1.0;
        reasons.push(`Fits your next ${nextSlot.effectiveMinutes}-minute work window`);
      } else {
        windowFit = Math.max(0.15, nextSlot.effectiveMinutes / task.remainingEffortMinutes);
      }
    }

    // 5. Deadline risk (0..1)
    let deadlineRisk = 0.2;
    if (task.feasibilityStatus === 'overloaded') {
      deadlineRisk = 1.0;
      reasons.push('Feasibility analysis flags deadline capacity shortage');
    } else if (task.feasibilityStatus === 'at_risk') {
      deadlineRisk = 0.7;
      reasons.push('Tight slack before deadline');
    }

    // 6. Existing progress (0..1)
    let existingProgress = 0;
    if (
      task.effectiveEstimateMinutes !== null &&
      task.effectiveEstimateMinutes > 0 &&
      task.actualEffortMinutes > 0
    ) {
      existingProgress = Math.min(1, task.actualEffortMinutes / task.effectiveEstimateMinutes);
      if (existingProgress >= 0.25) {
        reasons.push('Already in progress with recorded focus effort');
      }
    }

    if (reasons.length === 0) {
      reasons.push('Actionable with no unresolved prerequisites');
    }

    const totalScore =
      deadlineUrgency * RECOMMENDATION_WEIGHTS.deadlineUrgency +
      priority * RECOMMENDATION_WEIGHTS.priority +
      downstreamImpact * RECOMMENDATION_WEIGHTS.downstreamImpact +
      windowFit * RECOMMENDATION_WEIGHTS.windowFit +
      deadlineRisk * RECOMMENDATION_WEIGHTS.deadlineRisk +
      existingProgress * RECOMMENDATION_WEIGHTS.existingProgress;

    return {
      taskId: task.id,
      title: task.title,
      category: task.category,
      priority: task.priority,
      dueAt: task.dueAt ? task.dueAt.toISOString() : null,
      remainingEffortMinutes: task.remainingEffortMinutes,
      totalScore: round3(totalScore),
      scoreBreakdown: {
        deadlineUrgency: round3(deadlineUrgency),
        priority: round3(priority),
        downstreamImpact: round3(downstreamImpact),
        windowFit: round3(windowFit),
        deadlineRisk: round3(deadlineRisk),
        existingProgress: round3(existingProgress),
      },
      reasons,
    };
  });

  return scored.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (a.dueAt && b.dueAt) {
      const diff = Date.parse(a.dueAt) - Date.parse(b.dueAt);
      if (diff !== 0) return diff;
    } else if (a.dueAt && !b.dueAt) {
      return -1;
    } else if (!a.dueAt && b.dueAt) {
      return 1;
    }
    const pDiff = getTaskPriorityWeight(b.priority) - getTaskPriorityWeight(a.priority);
    if (pDiff !== 0) return pDiff;
    return a.taskId.localeCompare(b.taskId);
  });
}

export interface SuggestedWorkBlock {
  taskId: string;
  taskTitle: string;
  dateKey: string;
  startAt: string;
  endAt: string;
  durationMinutes: number;
  reason: string;
}

export interface SuggestedScheduleResult {
  suggestedBlocks: SuggestedWorkBlock[];
  unscheduledTaskIds: string[];
}

/**
 * Generates non-overlapping candidate work blocks across available windows,
 * honoring prerequisite completion times and configured break intervals.
 */
export function generateSuggestedSchedule(
  tasks: readonly RecommendationTaskInput[],
  recommendations: readonly TaskRecommendation[],
  availableSlots: readonly AvailableTimeSlot[],
  defaultBreakMinutes: number,
  maxBlockMinutes: number = 90,
): SuggestedScheduleResult {
  const rankMap = new Map<string, number>();
  const reasonMap = new Map<string, string>();
  recommendations.forEach((rec, idx) => {
    rankMap.set(rec.taskId, idx);
    reasonMap.set(rec.taskId, rec.reasons[0] ?? 'Recommended work block');
  });

  const pendingEstimated = tasks.filter(
    (t) =>
      t.status === 'pending' &&
      !t.isBlocked &&
      t.remainingEffortMinutes !== null &&
      t.remainingEffortMinutes > 0,
  );

  // Respect prerequisite ordering while prioritizing recommendation score
  const taskMap = new Map(pendingEstimated.map((t) => [t.id, t]));
  const sortedCandidates = [...pendingEstimated].sort(
    (a, b) => (rankMap.get(a.id) ?? 999) - (rankMap.get(b.id) ?? 999),
  );
  const ordered: RecommendationTaskInput[] = [];
  const emitted = new Set<string>();
  const visit = (t: RecommendationTaskInput) => {
    if (emitted.has(t.id)) return;
    for (const pid of t.dependsOnTaskIds) {
      const p = taskMap.get(pid);
      if (p) visit(p);
    }
    emitted.add(t.id);
    ordered.push(t);
  };
  for (const t of sortedCandidates) {
    visit(t);
  }

  const slotCursors = availableSlots.map((s) => ({
    dateKey: s.dateKey,
    cursorMs: s.startAt.getTime(),
    endMs: s.startAt.getTime() + s.effectiveMinutes * 60_000,
  }));

  const taskEndMs = new Map<string, number>();
  const suggestedBlocks: SuggestedWorkBlock[] = [];
  const unscheduledTaskIds: string[] = [];

  for (const task of ordered) {
    let remaining = task.remainingEffortMinutes ?? 0;
    let earliestMs = 0;
    for (const pid of task.dependsOnTaskIds) {
      const pEnd = taskEndMs.get(pid);
      if (pEnd !== undefined && pEnd > earliestMs) {
        earliestMs = pEnd;
      }
    }

    for (const slot of slotCursors) {
      if (remaining <= 0) break;
      const startMs = Math.max(slot.cursorMs, earliestMs);
      const availMin = Math.floor((slot.endMs - startMs) / 60_000);
      if (availMin < 15) continue;

      const blockMin = Math.min(remaining, availMin, maxBlockMinutes);
      const endMs = startMs + blockMin * 60_000;

      suggestedBlocks.push({
        taskId: task.id,
        taskTitle: task.title,
        dateKey: slot.dateKey,
        startAt: new Date(startMs).toISOString(),
        endAt: new Date(endMs).toISOString(),
        durationMinutes: blockMin,
        reason: reasonMap.get(task.id) ?? 'Recommended priority work',
      });

      slot.cursorMs = endMs + defaultBreakMinutes * 60_000;
      remaining -= blockMin;
      taskEndMs.set(task.id, endMs);
    }

    if (remaining > 0) {
      unscheduledTaskIds.push(task.id);
    }
  }

  return {
    suggestedBlocks,
    unscheduledTaskIds,
  };
}
