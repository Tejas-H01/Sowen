import Dexie, { type Table } from 'dexie';
import type {
  CreateTaskRequest,
  DashboardData,
  SyncTaskOperation,
  TaskDto,
  TaskListData,
  TaskListQuery,
  UpdateTaskRequest,
} from '@sowen/contracts';
import {
  classifyDeadlineCondition,
  computeDashboardCounts,
  getCalendarDateKey,
  getTaskPriorityWeight,
} from '@sowen/domain';

export interface OutboxRecord {
  seq?: number;
  operationId: string;
  clientUuid: string;
  type: SyncTaskOperation['type'];
  operation: SyncTaskOperation;
  localTitle: string;
  createdAt: string;
}

export interface SyncConflictRecord {
  operationId: string;
  clientUuid: string;
  type: SyncTaskOperation['type'];
  localTitle: string;
  message: string;
  operation: SyncTaskOperation;
  serverTask: TaskDto | null;
  detectedAt: string;
}

export interface SyncMetaRecord {
  key: string;
  value: string;
}

export class SowenOfflineDb extends Dexie {
  public tasks!: Table<TaskDto, string>;
  public outbox!: Table<OutboxRecord, number>;
  public conflicts!: Table<SyncConflictRecord, string>;
  public meta!: Table<SyncMetaRecord, string>;

  constructor(userId: string) {
    super(`sowen_db_${userId}`);
    this.version(1).stores({
      tasks: 'clientUuid, id, status, updatedAt',
      outbox: '++seq, operationId, clientUuid, createdAt',
      conflicts: 'operationId, clientUuid',
      meta: 'key',
    });
  }
}

const dbInstances = new Map<string, SowenOfflineDb>();

export function getOfflineDbForUser(userId: string): SowenOfflineDb {
  let instance = dbInstances.get(userId);
  if (!instance) {
    instance = new SowenOfflineDb(userId);
    dbInstances.set(userId, instance);
  }
  return instance;
}

export async function clearOfflineDbForUser(userId: string): Promise<void> {
  const existing = dbInstances.get(userId);
  if (existing) {
    existing.close();
    dbInstances.delete(userId);
  }
  await Dexie.delete(`sowen_db_${userId}`);
}

export async function cacheServerTasks(userId: string, tasks: readonly TaskDto[]): Promise<void> {
  const db = getOfflineDbForUser(userId);
  await db.transaction('rw', db.tasks, db.outbox, async () => {
    for (const t of tasks) {
      const pendingForUuid = await db.outbox.where('clientUuid').equals(t.clientUuid).count();
      if (pendingForUuid === 0) {
        await db.tasks.put(t);
      }
    }
  });
}

export async function replaceOfflineTaskCache(
  userId: string,
  tasks: readonly TaskDto[],
  deletedClientUuids: readonly string[] = [],
): Promise<void> {
  const db = getOfflineDbForUser(userId);
  await db.transaction('rw', db.tasks, db.outbox, async () => {
    for (const delUuid of deletedClientUuids) {
      const pendingForUuid = await db.outbox.where('clientUuid').equals(delUuid).count();
      if (pendingForUuid === 0) {
        await db.tasks.delete(delUuid);
      }
    }
    for (const t of tasks) {
      const pendingForUuid = await db.outbox.where('clientUuid').equals(t.clientUuid).count();
      if (pendingForUuid === 0) {
        await db.tasks.put(t);
      }
    }
  });
}

export async function getOfflinePendingCounts(
  userId: string,
): Promise<{ outboxCount: number; conflictCount: number }> {
  const db = getOfflineDbForUser(userId);
  const [outboxCount, conflictCount] = await Promise.all([
    db.outbox.count(),
    db.conflicts.count(),
  ]);
  return { outboxCount, conflictCount };
}

export async function enqueueOfflineCreateTask(
  userId: string,
  timeZone: string,
  input: CreateTaskRequest,
): Promise<TaskDto> {
  const db = getOfflineDbForUser(userId);
  const now = new Date();
  const clientUuid = input.clientUuid ?? crypto.randomUUID();
  const operationId = crypto.randomUUID();
  const dueAtDate = input.dueAt ? new Date(input.dueAt) : null;

  const localTask: TaskDto = {
    id: clientUuid,
    clientUuid,
    title: input.title,
    description: input.description ?? '',
    priority: input.priority ?? 'medium',
    category: input.category ?? 'Personal',
    status: 'pending',
    deadlineCondition: classifyDeadlineCondition(dueAtDate, 'pending', timeZone, now),
    dueAt: dueAtDate ? dueAtDate.toISOString() : null,
    originalEstimateMinutes: input.originalEstimateMinutes ?? null,
    actualEffortSeconds: 0,
    actualEffortMinutes: 0,
    estimation: {
      originalEstimateMinutes: input.originalEstimateMinutes ?? null,
      suggestedAdjustedMinutes: input.originalEstimateMinutes ?? null,
      effectiveEstimateMinutes: input.originalEstimateMinutes ?? null,
      actualEffortMinutes: 0,
      remainingEffortMinutes: input.originalEstimateMinutes ?? null,
      isOverEstimate: false,
      confidence: input.originalEstimateMinutes ? 'cold_start' : 'unestimated',
      basis: input.originalEstimateMinutes ? 'cold_start' : 'unestimated',
      sampleCount: 0,
      adjustmentFactor: 1,
      feedbackStatus: 'none',
      explanation: 'Offline draft — calibration updates after sync.',
    },
    dependencies: {
      dependsOnTaskIds: [],
      isBlocked: false,
      isActionable: true,
      blockingReasons: [],
      downstreamCount: 0,
    },
    completedAt: null,
    version: 1,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  const operation: SyncTaskOperation = {
    operationId,
    clientUuid,
    type: 'create',
    payload: {
      title: localTask.title,
      description: localTask.description,
      priority: localTask.priority,
      category: localTask.category,
      dueAt: localTask.dueAt,
      originalEstimateMinutes: localTask.originalEstimateMinutes,
    },
  };

  await db.transaction('rw', db.tasks, db.outbox, async () => {
    await db.tasks.put(localTask);
    await db.outbox.add({
      operationId,
      clientUuid,
      type: 'create',
      operation,
      localTitle: localTask.title,
      createdAt: now.toISOString(),
    });
  });

  return localTask;
}

export async function enqueueOfflineUpdateTask(
  userId: string,
  timeZone: string,
  taskIdOrUuid: string,
  input: UpdateTaskRequest,
): Promise<TaskDto> {
  const db = getOfflineDbForUser(userId);
  const now = new Date();
  const existing =
    (await db.tasks.where('id').equals(taskIdOrUuid).first()) ??
    (await db.tasks.get(taskIdOrUuid));

  if (!existing) {
    throw new Error('Task not available in offline cache');
  }

  const nextDueAt =
    input.dueAt !== undefined ? (input.dueAt ? new Date(input.dueAt).toISOString() : null) : existing.dueAt;
  const updated: TaskDto = {
    ...existing,
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.priority !== undefined ? { priority: input.priority } : {}),
    ...(input.category !== undefined ? { category: input.category } : {}),
    dueAt: nextDueAt,
    ...(input.originalEstimateMinutes !== undefined
      ? { originalEstimateMinutes: input.originalEstimateMinutes }
      : {}),
    deadlineCondition: classifyDeadlineCondition(
      nextDueAt ? new Date(nextDueAt) : null,
      existing.status,
      timeZone,
      now,
    ),
    version: existing.version + 1,
    updatedAt: now.toISOString(),
  };

  const operationId = crypto.randomUUID();
  const payload: Omit<UpdateTaskRequest, 'version'> = {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.priority !== undefined ? { priority: input.priority } : {}),
    ...(input.category !== undefined ? { category: input.category } : {}),
    ...(input.dueAt !== undefined ? { dueAt: input.dueAt } : {}),
    ...(input.originalEstimateMinutes !== undefined
      ? { originalEstimateMinutes: input.originalEstimateMinutes }
      : {}),
  };

  await db.transaction('rw', db.tasks, db.outbox, async () => {
    await db.tasks.put(updated);
    await db.outbox.add({
      operationId,
      clientUuid: existing.clientUuid,
      type: 'update',
      operation: {
        operationId,
        clientUuid: existing.clientUuid,
        type: 'update',
        baseVersion: existing.version,
        payload,
      },
      localTitle: updated.title,
      createdAt: now.toISOString(),
    });
  });

  return updated;
}

export async function enqueueOfflineTaskStatusTransition(
  userId: string,
  timeZone: string,
  taskIdOrUuid: string,
  action: 'complete' | 'reopen',
  baseVersion: number,
): Promise<TaskDto> {
  const db = getOfflineDbForUser(userId);
  const now = new Date();
  const existing =
    (await db.tasks.where('id').equals(taskIdOrUuid).first()) ??
    (await db.tasks.get(taskIdOrUuid));

  if (!existing) {
    throw new Error('Task not available in offline cache');
  }

  const nextStatus = action === 'complete' ? 'completed' : 'pending';
  const updated: TaskDto = {
    ...existing,
    status: nextStatus,
    completedAt: nextStatus === 'completed' ? now.toISOString() : null,
    deadlineCondition: classifyDeadlineCondition(
      existing.dueAt ? new Date(existing.dueAt) : null,
      nextStatus,
      timeZone,
      now,
    ),
    version: existing.version + 1,
    updatedAt: now.toISOString(),
  };

  const operationId = crypto.randomUUID();
  await db.transaction('rw', db.tasks, db.outbox, async () => {
    await db.tasks.put(updated);
    await db.outbox.add({
      operationId,
      clientUuid: existing.clientUuid,
      type: action,
      operation: {
        operationId,
        clientUuid: existing.clientUuid,
        type: action,
        baseVersion,
      },
      localTitle: updated.title,
      createdAt: now.toISOString(),
    });
  });

  return updated;
}

export async function enqueueOfflineDeleteTask(
  userId: string,
  taskIdOrUuid: string,
  baseVersion: number,
): Promise<{ deletedId: string }> {
  const db = getOfflineDbForUser(userId);
  const now = new Date();
  const existing =
    (await db.tasks.where('id').equals(taskIdOrUuid).first()) ??
    (await db.tasks.get(taskIdOrUuid));

  if (!existing) {
    return { deletedId: taskIdOrUuid };
  }

  const operationId = crypto.randomUUID();
  await db.transaction('rw', db.tasks, db.outbox, async () => {
    await db.tasks.delete(existing.clientUuid);
    await db.outbox.add({
      operationId,
      clientUuid: existing.clientUuid,
      type: 'delete',
      operation: {
        operationId,
        clientUuid: existing.clientUuid,
        type: 'delete',
        baseVersion,
      },
      localTitle: existing.title,
      createdAt: now.toISOString(),
    });
  });

  return { deletedId: existing.id };
}

export async function queryOfflineTasks(
  userId: string,
  timeZone: string,
  query: Partial<TaskListQuery>,
  now: Date = new Date(),
): Promise<TaskListData> {
  const db = getOfflineDbForUser(userId);
  const all = await db.tasks.toArray();

  let filtered = all.map((t) => ({
    ...t,
    deadlineCondition: classifyDeadlineCondition(
      t.dueAt ? new Date(t.dueAt) : null,
      t.status,
      timeZone,
      now,
    ),
  }));

  if (query.status) {
    filtered = filtered.filter((t) => t.status === query.status);
  }
  if (query.priority) {
    filtered = filtered.filter((t) => t.priority === query.priority);
  }
  if (query.category) {
    filtered = filtered.filter((t) => t.category === query.category);
  }
  if (query.deadlineCondition) {
    filtered = filtered.filter((t) => t.deadlineCondition === query.deadlineCondition);
  }
  if (query.search && query.search.trim().length > 0) {
    const q = query.search.trim().toLowerCase();
    filtered = filtered.filter(
      (t) =>
        t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q),
    );
  }

  const sortBy = query.sortBy ?? 'dueAt';
  const dir = (query.sortOrder ?? 'asc') === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    if (sortBy === 'priority') {
      const diff = getTaskPriorityWeight(a.priority) - getTaskPriorityWeight(b.priority);
      if (diff !== 0) return diff * dir;
    } else if (sortBy === 'dueAt') {
      if (!a.dueAt && b.dueAt) return 1;
      if (a.dueAt && !b.dueAt) return -1;
      if (a.dueAt && b.dueAt) {
        const diff = Date.parse(a.dueAt) - Date.parse(b.dueAt);
        if (diff !== 0) return diff * dir;
      }
    } else if (sortBy === 'createdAt') {
      return (Date.parse(a.createdAt) - Date.parse(b.createdAt)) * dir;
    } else if (sortBy === 'updatedAt') {
      return (Date.parse(a.updatedAt) - Date.parse(b.updatedAt)) * dir;
    }
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });

  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const total = filtered.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  const start = (page - 1) * limit;

  return {
    items: filtered.slice(start, start + limit),
    pagination: { page, limit, total, totalPages },
  };
}

export async function queryOfflineDashboard(
  userId: string,
  timeZone: string,
  now: Date = new Date(),
): Promise<DashboardData> {
  const db = getOfflineDbForUser(userId);
  const all = await db.tasks.toArray();

  const dtos = all.map((t) => ({
    ...t,
    deadlineCondition: classifyDeadlineCondition(
      t.dueAt ? new Date(t.dueAt) : null,
      t.status,
      timeZone,
      now,
    ),
  }));

  const counts = computeDashboardCounts(
    dtos.map((t) => ({ dueAt: t.dueAt ? new Date(t.dueAt) : null, status: t.status })),
    timeZone,
    now,
  );

  return {
    timezone: timeZone,
    todayDateKey: getCalendarDateKey(now, timeZone),
    counts,
    overdueTasks: dtos.filter((t) => t.deadlineCondition === 'overdue'),
    dueTodayTasks: dtos.filter((t) => t.deadlineCondition === 'today'),
    upcomingTasks: dtos.filter((t) => t.deadlineCondition === 'upcoming'),
    completedTasks: dtos.filter((t) => t.status === 'completed').slice(0, 10),
  };
}
