import { computeTopologicalOrder, type DependencyGraphTaskNode } from './dependencies.js';
import { getCalendarDateKey, getTaskPriorityWeight, isValidIanaTimezone, type TaskPriorityLevel } from './time.js';

export interface DailyTimeWindow {
  startTime: string; // HH:mm (00:00..23:59)
  endTime: string; // HH:mm (00:01..24:00)
}

export interface WeekdayAvailabilityRule {
  weekday: number; // 0 (Sunday) .. 6 (Saturday)
  windows: DailyTimeWindow[];
}

export interface AvailabilityPolicyConfig {
  weeklySchedule: WeekdayAvailabilityRule[];
  bufferMinutesPerHour: number; // 0..30
  defaultBreakMinutes: number;
}

export interface AvailabilityDateException {
  dateKey: string; // YYYY-MM-DD in user's timezone
  isUnavailable: boolean;
  windows: DailyTimeWindow[];
}

export interface OccupiedTimeInterval {
  startAt: Date;
  endAt: Date;
}

export interface AvailableTimeSlot {
  dateKey: string;
  startAt: Date;
  endAt: Date;
  rawMinutes: number;
  effectiveMinutes: number;
}

export function parseTimeToMinutes(hhmm: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!match) {
    throw new RangeError(`Invalid time format: ${hhmm}`);
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours === 24 && minutes === 0) {
    return 1440;
  }
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    throw new RangeError(`Invalid time value: ${hhmm}`);
  }
  return hours * 60 + minutes;
}

export function validateNonOverlappingWindows(windows: readonly DailyTimeWindow[]): {
  valid: boolean;
  reason?: string;
} {
  const parsed = windows.map((w) => ({
    start: parseTimeToMinutes(w.startTime),
    end: parseTimeToMinutes(w.endTime),
    raw: w,
  }));

  for (const item of parsed) {
    if (item.start >= item.end) {
      return {
        valid: false,
        reason: `Window ${item.raw.startTime}-${item.raw.endTime} must end after it starts`,
      };
    }
  }

  const sorted = [...parsed].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1]!;
    const curr = sorted[i]!;
    if (prev.end > curr.start) {
      return {
        valid: false,
        reason: `Overlapping windows: ${prev.raw.startTime}-${prev.raw.endTime} and ${curr.raw.startTime}-${curr.raw.endTime}`,
      };
    }
  }

  return { valid: true };
}

function getZonedDateParts(
  utcDate: Date,
  timeZone: string,
): { year: number; month: number; day: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(utcDate);

  const read = (type: string): number =>
    Number(parts.find((p) => p.type === type)?.value ?? '0');

  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
  };
}

/**
 * Converts a local (YYYY-MM-DD, minutesFromMidnight) in an IANA timezone into a UTC Date.
 */
export function zonedDateTimeToUtc(
  dateKey: string,
  minutesFromMidnight: number,
  timeZone: string,
): Date {
  if (!isValidIanaTimezone(timeZone)) {
    throw new RangeError(`Invalid IANA time zone: ${timeZone}`);
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  const year = y ?? 2026;
  const month = m ?? 1;
  const day = d ?? 1;

  const extraDays = Math.floor(minutesFromMidnight / 1440);
  const minsInDay = minutesFromMidnight % 1440;
  const hour = Math.floor(minsInDay / 60);
  const minute = minsInDay % 60;

  const targetUtcAsIfLocal = Date.UTC(year, month - 1, day + extraDays, hour, minute, 0, 0);
  let candidateMs = targetUtcAsIfLocal;

  for (let i = 0; i < 2; i += 1) {
    const obs = getZonedDateParts(new Date(candidateMs), timeZone);
    const obsAsUtcMs = Date.UTC(obs.year, obs.month - 1, obs.day, obs.hour, obs.minute, 0, 0);
    const diffMs = obsAsUtcMs - targetUtcAsIfLocal;
    candidateMs -= diffMs;
  }

  return new Date(candidateMs);
}

export function getWeekdayInTimezone(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1, 12, 0, 0)).getUTCDay();
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const shifted = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + days, 12, 0, 0));
  return shifted.toISOString().slice(0, 10);
}

function subtractOccupiedIntervals(
  startMs: number,
  endMs: number,
  occupied: readonly OccupiedTimeInterval[],
): Array<{ startMs: number; endMs: number }> {
  let segments: Array<{ startMs: number; endMs: number }> = [{ startMs, endMs }];

  for (const occ of occupied) {
    const occStart = occ.startAt.getTime();
    const occEnd = occ.endAt.getTime();
    if (occEnd <= occStart) continue;

    const nextSegments: Array<{ startMs: number; endMs: number }> = [];
    for (const seg of segments) {
      if (occEnd <= seg.startMs || occStart >= seg.endMs) {
        nextSegments.push(seg);
        continue;
      }
      if (occStart > seg.startMs) {
        nextSegments.push({ startMs: seg.startMs, endMs: occStart });
      }
      if (occEnd < seg.endMs) {
        nextSegments.push({ startMs: occEnd, endMs: seg.endMs });
      }
    }
    segments = nextSegments;
  }

  return segments;
}

/**
 * Expands weekly recurring rules + dated exceptions into concrete future UTC slots,
 * subtracting already-approved planned blocks and applying configured hourly buffers.
 */
export function expandAvailableSlots(
  policy: AvailabilityPolicyConfig,
  exceptions: readonly AvailabilityDateException[],
  occupiedIntervals: readonly OccupiedTimeInterval[],
  timeZone: string,
  now: Date,
  horizonDays: number = 14,
): AvailableTimeSlot[] {
  const startDateKey = getCalendarDateKey(now, timeZone);
  const exceptionMap = new Map<string, AvailabilityDateException>();
  for (const ex of exceptions) {
    exceptionMap.set(ex.dateKey, ex);
  }

  const ruleMap = new Map<number, DailyTimeWindow[]>();
  for (const r of policy.weeklySchedule) {
    ruleMap.set(r.weekday, r.windows);
  }

  const slots: AvailableTimeSlot[] = [];
  const nowMs = now.getTime();

  for (let offset = 0; offset < horizonDays; offset += 1) {
    const dateKey = addDaysToDateKey(startDateKey, offset);
    const ex = exceptionMap.get(dateKey);

    let dayWindows: readonly DailyTimeWindow[];
    if (ex) {
      if (ex.isUnavailable) {
        continue;
      }
      dayWindows = ex.windows;
    } else {
      const weekday = getWeekdayInTimezone(dateKey);
      dayWindows = ruleMap.get(weekday) ?? [];
    }

    const sortedWindows = [...dayWindows].sort(
      (a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime),
    );

    for (const w of sortedWindows) {
      const winStart = zonedDateTimeToUtc(dateKey, parseTimeToMinutes(w.startTime), timeZone);
      const winEnd = zonedDateTimeToUtc(dateKey, parseTimeToMinutes(w.endTime), timeZone);
      const clampedStartMs = Math.max(nowMs, winStart.getTime());
      const endMs = winEnd.getTime();
      if (clampedStartMs >= endMs) {
        continue;
      }

      const freeSegments = subtractOccupiedIntervals(clampedStartMs, endMs, occupiedIntervals);
      for (const seg of freeSegments) {
        const rawMinutes = Math.floor((seg.endMs - seg.startMs) / 60_000);
        if (rawMinutes <= 0) continue;

        const bufferLoss = Math.floor((rawMinutes * policy.bufferMinutesPerHour) / 60);
        const effectiveMinutes = Math.max(0, rawMinutes - bufferLoss);
        if (effectiveMinutes <= 0) continue;

        slots.push({
          dateKey,
          startAt: new Date(seg.startMs),
          endAt: new Date(seg.endMs),
          rawMinutes,
          effectiveMinutes,
        });
      }
    }
  }

  return slots;
}

export type FeasibilityTaskStatus =
  | 'feasible'
  | 'at_risk'
  | 'overloaded'
  | 'blocked'
  | 'unestimated';

export interface FeasibilityTaskInput {
  id: string;
  title: string;
  priority: TaskPriorityLevel;
  status: 'pending' | 'completed';
  dueAt: Date | null;
  remainingEffortMinutes: number | null;
  isBlocked: boolean;
  blockingReasons: string[];
  dependsOnTaskIds: readonly string[];
}

export interface TaskFeasibilityEvaluation {
  taskId: string;
  title: string;
  feasibilityStatus: FeasibilityTaskStatus;
  remainingEffortMinutes: number | null;
  allocatedMinutes: number;
  unscheduledMinutes: number;
  dueAt: string | null;
  projectedFinishAt: string | null;
  explanation: string;
}

export interface WorkloadFeasibilityReport {
  horizonDays: number;
  totalAvailableMinutes: number;
  approvedPlannedMinutes: number;
  totalRequiredMinutes: number;
  remainingCapacityMinutes: number;
  capacityUtilizationRatio: number;
  deficitOrSurplusMinutes: number;
  overallStatus: 'feasible' | 'at_risk' | 'overloaded';
  unestimatedTaskCount: number;
  blockedTaskCount: number;
  atRiskTaskCount: number;
  overloadedTaskCount: number;
  taskEvaluations: TaskFeasibilityEvaluation[];
  summaryExplanation: string;
}

/**
 * Evaluates workload feasibility using a deadline-aware, dependency-respecting greedy heuristic.
 * Does not double-count available capacity across overlapping deadlines.
 */
export function evaluateWorkloadFeasibility(
  tasks: readonly FeasibilityTaskInput[],
  slots: readonly AvailableTimeSlot[],
  approvedPlannedMinutes: number,
  now: Date,
  horizonDays: number = 14,
): WorkloadFeasibilityReport {
  const pendingTasks = tasks.filter((t) => t.status === 'pending');
  const totalAvailableMinutes = slots.reduce((sum, s) => sum + s.effectiveMinutes, 0);

  // Clone mutable slot pools so capacity is never double-counted
  const slotPool = slots.map((s) => ({
    startMs: s.startAt.getTime(),
    endMs: s.endAt.getTime(),
    remainingEffectiveMinutes: s.effectiveMinutes,
  }));

  // Topological order ensures prerequisites are evaluated before dependents
  const graphNodes: DependencyGraphTaskNode[] = pendingTasks.map((t) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    deletedAt: null,
    dependsOnTaskIds: t.dependsOnTaskIds,
  }));
  const { orderedIds } = computeTopologicalOrder(graphNodes);
  const topoRank = new Map<string, number>();
  orderedIds.forEach((id, idx) => topoRank.set(id, idx));

  const sortedTasks = [...pendingTasks].sort((a, b) => {
    const aIsDepOfB = b.dependsOnTaskIds.includes(a.id);
    const bIsDepOfA = a.dependsOnTaskIds.includes(b.id);
    if (aIsDepOfB) return -1;
    if (bIsDepOfA) return 1;

    if (a.dueAt && b.dueAt) {
      const diff = a.dueAt.getTime() - b.dueAt.getTime();
      if (diff !== 0) return diff;
    } else if (a.dueAt && !b.dueAt) {
      return -1;
    } else if (!a.dueAt && b.dueAt) {
      return 1;
    }

    const prioDiff = getTaskPriorityWeight(b.priority) - getTaskPriorityWeight(a.priority);
    if (prioDiff !== 0) return prioDiff;

    return (topoRank.get(a.id) ?? 0) - (topoRank.get(b.id) ?? 0);
  });

  // Re-enforce topological ordering strictly when prerequisites exist
  const taskMap = new Map(pendingTasks.map((t) => [t.id, t]));
  const orderedTasks: FeasibilityTaskInput[] = [];
  const emitted = new Set<string>();
  const visit = (t: FeasibilityTaskInput) => {
    if (emitted.has(t.id)) return;
    for (const pid of t.dependsOnTaskIds) {
      const p = taskMap.get(pid);
      if (p) visit(p);
    }
    emitted.add(t.id);
    orderedTasks.push(t);
  };
  for (const t of sortedTasks) {
    visit(t);
  }

  const projectedFinishMsByTask = new Map<string, number>();
  const evaluations: TaskFeasibilityEvaluation[] = [];

  let totalRequiredMinutes = 0;
  let unestimatedTaskCount = 0;
  let blockedTaskCount = 0;
  let atRiskTaskCount = 0;
  let overloadedTaskCount = 0;

  for (const task of orderedTasks) {
    if (task.remainingEffortMinutes === null) {
      unestimatedTaskCount += 1;
      evaluations.push({
        taskId: task.id,
        title: task.title,
        feasibilityStatus: 'unestimated',
        remainingEffortMinutes: null,
        allocatedMinutes: 0,
        unscheduledMinutes: 0,
        dueAt: task.dueAt ? task.dueAt.toISOString() : null,
        projectedFinishAt: null,
        explanation: 'Unestimated task; add an estimate so capacity can be evaluated.',
      });
      continue;
    }

    totalRequiredMinutes += task.remainingEffortMinutes;

    if (task.isBlocked) {
      blockedTaskCount += 1;
    }

    let earliestMs = now.getTime();
    for (const pid of task.dependsOnTaskIds) {
      const pFinish = projectedFinishMsByTask.get(pid);
      if (pFinish !== undefined && pFinish > earliestMs) {
        earliestMs = pFinish;
      }
    }

    const deadlineMs = task.dueAt ? task.dueAt.getTime() : null;
    let remainingToAllocate = task.remainingEffortMinutes;
    let lastAllocatedEndMs: number | null = null;

    if (remainingToAllocate > 0 && !task.isBlocked) {
      for (const slot of slotPool) {
        if (slot.remainingEffectiveMinutes <= 0) continue;
        if (slot.endMs <= earliestMs) continue;
        if (deadlineMs !== null && slot.startMs >= deadlineMs) break;

        let usableEndMs = slot.endMs;
        if (deadlineMs !== null && deadlineMs < usableEndMs) {
          usableEndMs = deadlineMs;
        }
        const usableStartMs = Math.max(slot.startMs, earliestMs);
        const windowSpanMin = Math.floor((usableEndMs - usableStartMs) / 60_000);
        const canTake = Math.min(remainingToAllocate, slot.remainingEffectiveMinutes, windowSpanMin);
        if (canTake <= 0) continue;

        slot.remainingEffectiveMinutes -= canTake;
        remainingToAllocate -= canTake;
        lastAllocatedEndMs = usableStartMs + canTake * 60_000;
        if (remainingToAllocate === 0) break;
      }
    }

    const allocatedMinutes = task.remainingEffortMinutes - remainingToAllocate;
    const unscheduledMinutes = remainingToAllocate;
    if (lastAllocatedEndMs !== null) {
      projectedFinishMsByTask.set(task.id, lastAllocatedEndMs);
    }

    let status: FeasibilityTaskStatus;
    let explanation: string;

    if (task.isBlocked) {
      status = 'blocked';
      explanation = task.blockingReasons[0] ?? 'Blocked by unresolved prerequisite.';
    } else if (deadlineMs !== null && deadlineMs <= now.getTime() && task.remainingEffortMinutes > 0) {
      status = 'overloaded';
      overloadedTaskCount += 1;
      explanation = 'Deadline has already passed with remaining effort.';
    } else if (unscheduledMinutes > 0) {
      if (deadlineMs !== null) {
        status = 'overloaded';
        overloadedTaskCount += 1;
        explanation = `Only ${allocatedMinutes}m of ${task.remainingEffortMinutes}m fits in available windows before the deadline (${unscheduledMinutes}m short).`;
      } else {
        status = 'at_risk';
        atRiskTaskCount += 1;
        explanation = `Exceeds available ${horizonDays}-day capacity by ${unscheduledMinutes}m.`;
      }
    } else if (
      deadlineMs !== null &&
      lastAllocatedEndMs !== null &&
      deadlineMs - lastAllocatedEndMs < 120 * 60_000
    ) {
      status = 'at_risk';
      atRiskTaskCount += 1;
      explanation = 'Fits before deadline under current heuristic, but with less than 2 hours of slack.';
    } else {
      status = 'feasible';
      explanation =
        task.remainingEffortMinutes === 0
          ? 'No remaining effort needed.'
          : `Fits (${allocatedMinutes}m) within available capacity under the deadline-aware heuristic.`;
    }

    evaluations.push({
      taskId: task.id,
      title: task.title,
      feasibilityStatus: status,
      remainingEffortMinutes: task.remainingEffortMinutes,
      allocatedMinutes,
      unscheduledMinutes,
      dueAt: task.dueAt ? task.dueAt.toISOString() : null,
      projectedFinishAt: lastAllocatedEndMs ? new Date(lastAllocatedEndMs).toISOString() : null,
      explanation,
    });
  }

  const allocatedTotal = evaluations.reduce((sum, e) => sum + e.allocatedMinutes, 0);
  const remainingCapacityMinutes = Math.max(0, totalAvailableMinutes - allocatedTotal);
  const deficitOrSurplusMinutes = totalAvailableMinutes - totalRequiredMinutes;
  const capacityUtilizationRatio =
    totalAvailableMinutes > 0
      ? Math.round((totalRequiredMinutes / totalAvailableMinutes) * 1000) / 1000
      : totalRequiredMinutes > 0
        ? 1
        : 0;

  let overallStatus: 'feasible' | 'at_risk' | 'overloaded' = 'feasible';
  if (overloadedTaskCount > 0 || deficitOrSurplusMinutes < 0) {
    overallStatus = 'overloaded';
  } else if (atRiskTaskCount > 0 || unestimatedTaskCount > 0 || blockedTaskCount > 0) {
    overallStatus = 'at_risk';
  }

  const summaryExplanation =
    overallStatus === 'overloaded'
      ? `Capacity deficit: ${totalRequiredMinutes}m required vs ${totalAvailableMinutes}m available over ${horizonDays} days.`
      : overallStatus === 'at_risk'
        ? `Capacity covers estimated work (${totalAvailableMinutes}m available, ${totalRequiredMinutes}m required), with ${atRiskTaskCount} tight-slack, ${blockedTaskCount} blocked, and ${unestimatedTaskCount} unestimated task(s).`
        : `Workload is feasible under the greedy deadline-aware heuristic (${totalRequiredMinutes}m required of ${totalAvailableMinutes}m available).`;

  return {
    horizonDays,
    totalAvailableMinutes,
    approvedPlannedMinutes,
    totalRequiredMinutes,
    remainingCapacityMinutes,
    capacityUtilizationRatio,
    deficitOrSurplusMinutes,
    overallStatus,
    unestimatedTaskCount,
    blockedTaskCount,
    atRiskTaskCount,
    overloadedTaskCount,
    taskEvaluations: evaluations,
    summaryExplanation,
  };
}
