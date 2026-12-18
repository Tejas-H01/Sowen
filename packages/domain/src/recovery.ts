import type { AvailableTimeSlot } from './availability.js';
import type { TaskPriorityLevel } from './time.js';

export interface RecoveryTaskInput {
  id: string;
  title: string;
  priority: TaskPriorityLevel;
  status: 'pending' | 'completed';
  dueAt: Date | null;
  remainingEffortMinutes: number | null;
  isOverEstimate: boolean;
  isBlocked: boolean;
  blockingReasons: string[];
  version: number;
}

export type RecoverySuggestionKind =
  | 'reschedule'
  | 'split'
  | 'revise_remaining'
  | 'allocate_block'
  | 'reprioritize'
  | 'resolve_prerequisite';

export interface RecoverySuggestionItem {
  kind: RecoverySuggestionKind;
  label: string;
  explanation: string;
  requiresApproval: true;
  suggestedDueAt?: string;
  suggestedPriority?: TaskPriorityLevel;
  suggestedBlockStartAt?: string;
  suggestedBlockEndAt?: string;
  suggestedSubtasks?: Array<{ title: string; estimateMinutes: number }>;
  suggestedRemainingMinutes?: number;
}

export interface OverdueTaskRecoveryAnalysis {
  taskId: string;
  title: string;
  version: number;
  dueAt: string;
  overdueHours: number;
  remainingEffortMinutes: number | null;
  isBlocked: boolean;
  suggestions: RecoverySuggestionItem[];
}

export interface OverdueRecoveryReport {
  overdueCount: number;
  blockedOverdueCount: number;
  totalBacklogMinutes: number;
  availableRecoveryMinutes: number;
  impactSummary: string;
  items: OverdueTaskRecoveryAnalysis[];
}

/**
 * Analyzes overdue pending tasks and generates explainable, approval-gated recovery actions.
 * Never mutates deadlines or task states automatically.
 */
export function analyzeOverdueRecovery(
  tasks: readonly RecoveryTaskInput[],
  availableSlots: readonly AvailableTimeSlot[],
  now: Date,
): OverdueRecoveryReport {
  const overdueTasks = tasks
    .filter(
      (t) =>
        t.status === 'pending' && t.dueAt !== null && t.dueAt.getTime() < now.getTime(),
    )
    .sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime());

  const availableRecoveryMinutes = availableSlots.reduce(
    (sum, s) => sum + s.effectiveMinutes,
    0,
  );
  const totalBacklogMinutes = overdueTasks.reduce(
    (sum, t) => sum + (t.remainingEffortMinutes ?? 0),
    0,
  );
  const blockedOverdueCount = overdueTasks.filter((t) => t.isBlocked).length;

  let slotCursorIdx = 0;
  const items: OverdueTaskRecoveryAnalysis[] = overdueTasks.map((task) => {
    const overdueHours = Math.max(
      1,
      Math.round((now.getTime() - task.dueAt!.getTime()) / (60 * 60_000)),
    );
    const suggestions: RecoverySuggestionItem[] = [];
    const needed = task.remainingEffortMinutes ?? 30;

    if (task.isBlocked) {
      suggestions.push({
        kind: 'resolve_prerequisite',
        label: 'Resolve blocking prerequisite first',
        explanation:
          task.blockingReasons[0] ?? 'Complete or unlink the prerequisite before scheduling.',
        requiresApproval: true,
      });
    }

    // Find a future slot that fits at least part of the overdue task
    const slot = availableSlots[slotCursorIdx] ?? availableSlots[0] ?? null;
    if (slot) {
      slotCursorIdx = Math.min(availableSlots.length - 1, slotCursorIdx + 1);
      const blockMin = Math.min(Math.max(15, needed), slot.effectiveMinutes);
      const blockEnd = new Date(slot.startAt.getTime() + blockMin * 60_000);
      suggestions.push({
        kind: 'reschedule',
        label: `Reschedule deadline to ${slot.dateKey}`,
        explanation: `Align deadline with available capacity (${slot.effectiveMinutes}m slot on ${slot.dateKey}).`,
        requiresApproval: true,
        suggestedDueAt: slot.endAt.toISOString(),
      });

      if (!task.isBlocked) {
        suggestions.push({
          kind: 'allocate_block',
          label: `Allocate ${blockMin}m recovery block`,
          explanation: `Reserve dedicated recovery time on ${slot.dateKey} without changing the deadline.`,
          requiresApproval: true,
          suggestedBlockStartAt: slot.startAt.toISOString(),
          suggestedBlockEndAt: blockEnd.toISOString(),
        });
      }
    } else {
      const fallbackDue = new Date(now.getTime() + 48 * 60 * 60_000);
      suggestions.push({
        kind: 'reschedule',
        label: 'Reschedule +48 hours',
        explanation: 'No immediate availability window found; defer deadline by 48 hours.',
        requiresApproval: true,
        suggestedDueAt: fallbackDue.toISOString(),
      });
    }

    if (task.remainingEffortMinutes !== null && task.remainingEffortMinutes >= 90) {
      const half = Math.max(15, Math.ceil(task.remainingEffortMinutes / 2));
      suggestions.push({
        kind: 'split',
        label: 'Split into 2 smaller tasks',
        explanation: `Break ${task.remainingEffortMinutes}m remaining effort into two ~${half}m increments.`,
        requiresApproval: true,
        suggestedSubtasks: [
          { title: `${task.title} — Part 1`, estimateMinutes: half },
          {
            title: `${task.title} — Part 2`,
            estimateMinutes: Math.max(15, task.remainingEffortMinutes - half),
          },
        ],
      });
    }

    if (task.isOverEstimate || task.remainingEffortMinutes === null) {
      suggestions.push({
        kind: 'revise_remaining',
        label: 'Revise remaining effort to 30m',
        explanation:
          task.remainingEffortMinutes === null
            ? 'Set a realistic remaining estimate so this backlog item fits into capacity planning.'
            : 'Task has exceeded its estimate; explicitly set remaining work.',
        requiresApproval: true,
        suggestedRemainingMinutes: 30,
      });
    }

    if (task.priority === 'low') {
      suggestions.push({
        kind: 'reprioritize',
        label: 'Elevate priority to Medium',
        explanation: 'Overdue backlog items may remain starved unless priority is reviewed.',
        requiresApproval: true,
        suggestedPriority: 'medium',
      });
    }

    return {
      taskId: task.id,
      title: task.title,
      version: task.version,
      dueAt: task.dueAt!.toISOString(),
      overdueHours,
      remainingEffortMinutes: task.remainingEffortMinutes,
      isBlocked: task.isBlocked,
      suggestions,
    };
  });

  const impactSummary =
    overdueTasks.length === 0
      ? 'No overdue commitments.'
      : totalBacklogMinutes > availableRecoveryMinutes
        ? `${overdueTasks.length} overdue task(s) totaling ${totalBacklogMinutes}m exceed available capacity (${availableRecoveryMinutes}m); rescheduling or splitting is recommended.`
        : `${overdueTasks.length} overdue task(s) (${totalBacklogMinutes}m backlog) can fit within your ${availableRecoveryMinutes}m upcoming availability once rescheduled or scheduled.`;

  return {
    overdueCount: overdueTasks.length,
    blockedOverdueCount,
    totalBacklogMinutes,
    availableRecoveryMinutes,
    impactSummary,
    items,
  };
}
