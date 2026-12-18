export type TaskLifecycleStatus = 'pending' | 'completed';
export type DerivedDeadlineCondition = 'none' | 'overdue' | 'today' | 'upcoming';
export type TaskPriorityLevel = 'low' | 'medium' | 'high';

/**
 * Validates whether a string is a recognized IANA time zone identifier.
 */
export function isValidIanaTimezone(timeZone: string): boolean {
  if (!timeZone || timeZone.trim().length === 0) {
    return false;
  }
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Converts a UTC Date into a YYYY-MM-DD calendar date key in the given IANA time zone.
 */
export function getCalendarDateKey(utcDate: Date, timeZone: string): string {
  if (!isValidIanaTimezone(timeZone)) {
    throw new RangeError(`Invalid IANA time zone: ${timeZone}`);
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(utcDate);
}

/**
 * Derives deadline condition from persisted task state, explicit `now`, and user time zone.
 * Persisted lifecycle status remains independent of derived urgency conditions.
 */
export function classifyDeadlineCondition(
  dueAt: Date | null,
  status: TaskLifecycleStatus,
  timeZone: string,
  now: Date,
): DerivedDeadlineCondition {
  if (!dueAt || status !== 'pending') {
    return 'none';
  }

  if (dueAt.getTime() < now.getTime()) {
    return 'overdue';
  }

  const dueDay = getCalendarDateKey(dueAt, timeZone);
  const todayDay = getCalendarDateKey(now, timeZone);

  return dueDay === todayDay ? 'today' : 'upcoming';
}

export function getTaskPriorityWeight(priority: TaskPriorityLevel): number {
  switch (priority) {
    case 'high':
      return 3;
    case 'medium':
      return 2;
    case 'low':
      return 1;
  }
}

export interface DashboardTaskInput {
  dueAt: Date | null;
  status: TaskLifecycleStatus;
}

export interface ComputedDashboardCounts {
  pending: number;
  completed: number;
  overdue: number;
  dueToday: number;
  upcoming: number;
}

/**
 * Computes dashboard counts deterministically from task lifecycle status and derived deadline conditions.
 */
export function computeDashboardCounts(
  tasks: readonly DashboardTaskInput[],
  timeZone: string,
  now: Date,
): ComputedDashboardCounts {
  const counts: ComputedDashboardCounts = {
    pending: 0,
    completed: 0,
    overdue: 0,
    dueToday: 0,
    upcoming: 0,
  };

  for (const task of tasks) {
    if (task.status === 'completed') {
      counts.completed += 1;
      continue;
    }

    counts.pending += 1;
    const condition = classifyDeadlineCondition(task.dueAt, task.status, timeZone, now);
    if (condition === 'overdue') {
      counts.overdue += 1;
    } else if (condition === 'today') {
      counts.dueToday += 1;
    } else if (condition === 'upcoming') {
      counts.upcoming += 1;
    }
  }

  return counts;
}
