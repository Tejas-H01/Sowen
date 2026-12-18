import { addDaysToDateKey } from './availability.js';
import { computeMedian } from './estimation.js';
import type { WorkSessionMode } from './focusMath.js';
import { getCalendarDateKey, type TaskLifecycleStatus } from './time.js';

export interface InsightsTaskInput {
  id: string;
  title: string;
  category: string;
  status: TaskLifecycleStatus;
  dueAt: Date | null;
  completedAt: Date | null;
  originalEstimateMinutes: number | null;
}

export interface InsightsSessionInput {
  id: string;
  taskId: string | null;
  mode: WorkSessionMode;
  status: 'active' | 'paused' | 'completed' | 'cancelled';
  endedAt: Date | null;
  actualEffortSeconds: number;
}

export interface DailyInsightPoint {
  dateKey: string;
  timerFocusSeconds: number;
  manualFocusSeconds: number;
  totalFocusSeconds: number;
  completedTaskCount: number;
  completedLateCount: number;
}

export interface ModeDistributionItem {
  mode: WorkSessionMode;
  sessionCount: number;
  totalSeconds: number;
}

export interface CategoryDistributionItem {
  category: string;
  totalSeconds: number;
  completedTaskCount: number;
}

export interface EstimateComparisonItem {
  taskId: string;
  title: string;
  category: string;
  originalEstimateMinutes: number;
  actualEffortMinutes: number;
  ratio: number;
}

export interface ProductivityInsightsResult {
  timezone: string;
  startDateKey: string;
  endDateKey: string;
  totalDays: number;
  totalTimerSeconds: number;
  totalManualSeconds: number;
  totalFocusSeconds: number;
  completedTasksInRange: number;
  currentOverdueCount: number;
  completedLateInRange: number;
  productiveDaysCount: number;
  estimationAccuracy: {
    sampleCount: number;
    insufficientData: boolean;
    medianActualToEstimatedRatio: number | null;
    meanAbsoluteErrorMinutes: number | null;
  };
  dailySeries: DailyInsightPoint[];
  byMode: ModeDistributionItem[];
  byCategory: CategoryDistributionItem[];
  estimateComparisons: EstimateComparisonItem[];
}

/**
 * Escapes a single CSV field and neutralizes formula injection (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '""';
  }
  const raw = String(value);
  const formulaSafe = /^[ \t\r\n]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

/**
 * Computes timezone-aware productivity insights without fabricating missing history.
 */
export function computeProductivityInsights(
  tasks: readonly InsightsTaskInput[],
  sessions: readonly InsightsSessionInput[],
  timeZone: string,
  now: Date,
  days: number,
): ProductivityInsightsResult {
  const endDateKey = getCalendarDateKey(now, timeZone);
  const startDateKey = addDaysToDateKey(endDateKey, -(days - 1));

  const dailyMap = new Map<string, DailyInsightPoint>();
  for (let i = 0; i < days; i += 1) {
    const dateKey = addDaysToDateKey(startDateKey, i);
    dailyMap.set(dateKey, {
      dateKey,
      timerFocusSeconds: 0,
      manualFocusSeconds: 0,
      totalFocusSeconds: 0,
      completedTaskCount: 0,
      completedLateCount: 0,
    });
  }

  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const modeMap = new Map<WorkSessionMode, { count: number; seconds: number }>([
    ['pomodoro', { count: 0, seconds: 0 }],
    ['deep_work', { count: 0, seconds: 0 }],
    ['stopwatch', { count: 0, seconds: 0 }],
    ['manual', { count: 0, seconds: 0 }],
  ]);
  const categoryEffortMap = new Map<string, { seconds: number; completedTasks: number }>();
  const taskTotalEffortSeconds = new Map<string, number>();

  let totalTimerSeconds = 0;
  let totalManualSeconds = 0;

  for (const s of sessions) {
    if (s.status !== 'completed' || !s.endedAt) continue;
    if (s.taskId) {
      taskTotalEffortSeconds.set(
        s.taskId,
        (taskTotalEffortSeconds.get(s.taskId) ?? 0) + s.actualEffortSeconds,
      );
    }

    const dayKey = getCalendarDateKey(s.endedAt, timeZone);
    const bucket = dailyMap.get(dayKey);
    if (!bucket) continue;

    if (s.mode === 'manual') {
      bucket.manualFocusSeconds += s.actualEffortSeconds;
      totalManualSeconds += s.actualEffortSeconds;
    } else {
      bucket.timerFocusSeconds += s.actualEffortSeconds;
      totalTimerSeconds += s.actualEffortSeconds;
    }
    bucket.totalFocusSeconds += s.actualEffortSeconds;

    const modeEntry = modeMap.get(s.mode)!;
    modeEntry.count += 1;
    modeEntry.seconds += s.actualEffortSeconds;

    const cat = s.taskId ? (taskById.get(s.taskId)?.category ?? 'Other') : 'Task-independent';
    const catEntry = categoryEffortMap.get(cat) ?? { seconds: 0, completedTasks: 0 };
    catEntry.seconds += s.actualEffortSeconds;
    categoryEffortMap.set(cat, catEntry);
  }

  let completedTasksInRange = 0;
  let currentOverdueCount = 0;
  let completedLateInRange = 0;
  const estimateComparisons: EstimateComparisonItem[] = [];

  for (const t of tasks) {
    if (t.status === 'pending' && t.dueAt && t.dueAt.getTime() < now.getTime()) {
      currentOverdueCount += 1;
    }

    if (t.status !== 'completed' || !t.completedAt) continue;
    const dayKey = getCalendarDateKey(t.completedAt, timeZone);
    const bucket = dailyMap.get(dayKey);
    if (!bucket) continue;

    completedTasksInRange += 1;
    bucket.completedTaskCount += 1;
    if (t.dueAt && t.completedAt.getTime() > t.dueAt.getTime()) {
      completedLateInRange += 1;
      bucket.completedLateCount += 1;
    }

    const catEntry = categoryEffortMap.get(t.category) ?? { seconds: 0, completedTasks: 0 };
    catEntry.completedTasks += 1;
    categoryEffortMap.set(t.category, catEntry);

    const actualSeconds = taskTotalEffortSeconds.get(t.id) ?? 0;
    if (t.originalEstimateMinutes && t.originalEstimateMinutes > 0 && actualSeconds >= 60) {
      const actualMinutes = Math.round(actualSeconds / 60);
      estimateComparisons.push({
        taskId: t.id,
        title: t.title,
        category: t.category,
        originalEstimateMinutes: t.originalEstimateMinutes,
        actualEffortMinutes: actualMinutes,
        ratio: Math.round((actualMinutes / t.originalEstimateMinutes) * 100) / 100,
      });
    }
  }

  const dailySeries = Array.from(dailyMap.values());
  const productiveDaysCount = dailySeries.filter(
    (d) => d.totalFocusSeconds > 0 || d.completedTaskCount > 0,
  ).length;

  const insufficientData = estimateComparisons.length < 3;
  const medianActualToEstimatedRatio = insufficientData
    ? null
    : Math.round(computeMedian(estimateComparisons.map((c) => c.ratio)) * 100) / 100;
  const meanAbsoluteErrorMinutes = insufficientData
    ? null
    : Math.round(
        estimateComparisons.reduce(
          (sum, c) => sum + Math.abs(c.actualEffortMinutes - c.originalEstimateMinutes),
          0,
        ) / estimateComparisons.length,
      );

  return {
    timezone: timeZone,
    startDateKey,
    endDateKey,
    totalDays: days,
    totalTimerSeconds,
    totalManualSeconds,
    totalFocusSeconds: totalTimerSeconds + totalManualSeconds,
    completedTasksInRange,
    currentOverdueCount,
    completedLateInRange,
    productiveDaysCount,
    estimationAccuracy: {
      sampleCount: estimateComparisons.length,
      insufficientData,
      medianActualToEstimatedRatio,
      meanAbsoluteErrorMinutes,
    },
    dailySeries,
    byMode: Array.from(modeMap.entries()).map(([mode, stats]) => ({
      mode,
      sessionCount: stats.count,
      totalSeconds: stats.seconds,
    })),
    byCategory: Array.from(categoryEffortMap.entries())
      .map(([category, stats]) => ({
        category,
        totalSeconds: stats.seconds,
        completedTaskCount: stats.completedTasks,
      }))
      .sort((a, b) => b.totalSeconds - a.totalSeconds),
    estimateComparisons,
  };
}
