import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import type {
  AcceptTaskEstimationRequest,
  CreateTaskRequest,
  DashboardData,
  ReviseRemainingEffortRequest,
  TaskDto,
  TaskListData,
  TaskListQuery,
  UpdateTaskRequest,
} from '@sowen/contracts';
import {
  analyzeTaskDependencies,
  buildUserEstimationBaseline,
  classifyDeadlineCondition,
  computeDashboardCounts,
  evaluateTaskEstimation,
  getCalendarDateKey,
  getTaskPriorityWeight,
  type DependencyGraphTaskNode,
  type UserEstimationBaseline,
} from '@sowen/domain';
import { AppError } from '../errors/AppError.js';
import { TaskModel, type TaskDocument } from '../models/Task.model.js';
import { WorkSessionModel } from '../models/WorkSession.model.js';
import { loadUserDependencyNodes } from './dependencies.service.js';
import {
  computeSuggestedMinutesForTask,
  loadUserEstimationBaseline,
} from './estimation.service.js';
import { recordTaskCompletionReward } from './gamification.service.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertValidTaskId(taskId: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(taskId)) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Task not found',
    });
  }
  return new Types.ObjectId(taskId);
}

async function loadTaskEffortSecondsMap(
  userId: string,
  taskIds: Types.ObjectId[],
): Promise<Map<string, number>> {
  if (taskIds.length === 0) {
    return new Map();
  }

  const rows = await WorkSessionModel.aggregate<{ _id: Types.ObjectId; totalSeconds: number }>([
    {
      $match: {
        userId: new Types.ObjectId(userId),
        taskId: { $in: taskIds },
        status: 'completed',
      },
    },
    {
      $group: {
        _id: '$taskId',
        totalSeconds: { $sum: '$actualEffortSeconds' },
      },
    },
  ]);

  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row._id.toString(), row.totalSeconds);
  }
  return map;
}

export type TaskDtoSource = Pick<
  TaskDocument,
  | '_id'
  | 'clientUuid'
  | 'title'
  | 'description'
  | 'priority'
  | 'category'
  | 'status'
  | 'dueAt'
  | 'originalEstimateMinutes'
  | 'adjustedEstimateMinutes'
  | 'remainingEffortOverrideMinutes'
  | 'estimationFeedbackStatus'
  | 'dependsOnTaskIds'
  | 'completedAt'
  | 'version'
  | 'createdAt'
  | 'updatedAt'
>;

export function toTaskDto(
  task: TaskDtoSource,
  timeZone: string,
  now: Date,
  actualEffortSeconds: number = 0,
  baseline: UserEstimationBaseline = buildUserEstimationBaseline([]),
  dependencyNodes: readonly DependencyGraphTaskNode[] = [],
): TaskDto {
  const estimation = evaluateTaskEstimation(
    {
      category: task.category,
      status: task.status,
      originalEstimateMinutes: task.originalEstimateMinutes,
      acceptedEstimateMinutes: task.adjustedEstimateMinutes ?? null,
      remainingEffortOverrideMinutes: task.remainingEffortOverrideMinutes ?? null,
      feedbackStatus: task.estimationFeedbackStatus ?? 'none',
      actualEffortSeconds,
    },
    baseline,
  );

  const taskIdStr = task._id.toString();
  const depAnalysis = analyzeTaskDependencies(dependencyNodes, taskIdStr);

  return {
    id: taskIdStr,
    clientUuid: task.clientUuid,
    title: task.title,
    description: task.description,
    priority: task.priority,
    category: task.category,
    status: task.status,
    deadlineCondition: classifyDeadlineCondition(task.dueAt, task.status, timeZone, now),
    dueAt: task.dueAt ? task.dueAt.toISOString() : null,
    originalEstimateMinutes: task.originalEstimateMinutes,
    actualEffortSeconds,
    actualEffortMinutes: Math.round(actualEffortSeconds / 60),
    estimation,
    dependencies: {
      dependsOnTaskIds: (task.dependsOnTaskIds ?? []).map((id) => id.toString()),
      isBlocked: depAnalysis.isBlocked,
      isActionable: depAnalysis.isActionable,
      blockingReasons: depAnalysis.blockingReasons,
      downstreamCount: depAnalysis.downstreamImpactIds.length,
    },
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    version: task.version,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

async function mapTaskDtos(
  userId: string,
  timeZone: string,
  docs: readonly TaskDtoSource[],
  now: Date = new Date(),
): Promise<TaskDto[]> {
  if (docs.length === 0) {
    return [];
  }
  const [effortMap, baseline, dependencyNodes] = await Promise.all([
    loadTaskEffortSecondsMap(
      userId,
      docs.map((doc) => doc._id),
    ),
    loadUserEstimationBaseline(userId),
    loadUserDependencyNodes(userId),
  ]);
  return docs.map((doc) =>
    toTaskDto(
      doc,
      timeZone,
      now,
      effortMap.get(doc._id.toString()) ?? 0,
      baseline,
      dependencyNodes,
    ),
  );
}

function sortTasks(
  tasks: TaskDto[],
  sortBy: TaskListQuery['sortBy'],
  sortOrder: TaskListQuery['sortOrder'],
): TaskDto[] {
  const dir = sortOrder === 'asc' ? 1 : -1;

  return [...tasks].sort((a, b) => {
    if (sortBy === 'priority') {
      const diff = getTaskPriorityWeight(a.priority) - getTaskPriorityWeight(b.priority);
      if (diff !== 0) return diff * dir;
    } else if (sortBy === 'dueAt') {
      if (a.dueAt === null && b.dueAt !== null) return 1;
      if (a.dueAt !== null && b.dueAt === null) return -1;
      if (a.dueAt !== null && b.dueAt !== null) {
        const diff = Date.parse(a.dueAt) - Date.parse(b.dueAt);
        if (diff !== 0) return diff * dir;
      }
    } else if (sortBy === 'createdAt') {
      const diff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
      if (diff !== 0) return diff * dir;
    } else if (sortBy === 'updatedAt') {
      const diff = Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
      if (diff !== 0) return diff * dir;
    }

    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

export async function createTaskForUser(
  userId: string,
  timeZone: string,
  input: CreateTaskRequest,
): Promise<TaskDto> {
  const clientUuid = input.clientUuid ?? randomUUID();

  try {
    const created = await TaskModel.create({
      clientUuid,
      userId: new Types.ObjectId(userId),
      title: input.title,
      description: input.description,
      priority: input.priority,
      category: input.category,
      status: 'pending',
      dueAt: input.dueAt ? new Date(input.dueAt) : null,
      originalEstimateMinutes: input.originalEstimateMinutes ?? null,
      completedAt: null,
      version: 1,
      deletedAt: null,
    });

    const [dto] = await mapTaskDtos(userId, timeZone, [created]);
    return dto!;
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: number }).code === 11000
    ) {
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'A task with this client identifier already exists',
      });
    }
    throw err;
  }
}

export async function getTaskForUser(
  userId: string,
  timeZone: string,
  taskId: string,
): Promise<TaskDto> {
  const objectId = assertValidTaskId(taskId);
  const task = await TaskModel.findOne({
    _id: objectId,
    userId: new Types.ObjectId(userId),
    deletedAt: null,
  }).lean();

  if (!task) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Task not found',
    });
  }

  const [dto] = await mapTaskDtos(userId, timeZone, [task]);
  return dto!;
}

export async function listTasksForUser(
  userId: string,
  timeZone: string,
  query: TaskListQuery,
): Promise<TaskListData> {
  const filter: Record<string, unknown> = {
    userId: new Types.ObjectId(userId),
    deletedAt: null,
  };

  if (query.status) {
    filter['status'] = query.status;
  }
  if (query.priority) {
    filter['priority'] = query.priority;
  }
  if (query.category) {
    filter['category'] = query.category;
  }
  if (query.search && query.search.trim().length > 0) {
    const escaped = escapeRegex(query.search.trim());
    const regex = new RegExp(escaped, 'i');
    filter['$or'] = [{ title: regex }, { description: regex }];
  }

  const docs = await TaskModel.find(filter).lean();
  const now = new Date();
  let mapped = await mapTaskDtos(userId, timeZone, docs, now);

  if (query.deadlineCondition) {
    mapped = mapped.filter((task) => task.deadlineCondition === query.deadlineCondition);
  }

  const sorted = sortTasks(mapped, query.sortBy, query.sortOrder);
  const total = sorted.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
  const start = (query.page - 1) * query.limit;
  const items = sorted.slice(start, start + query.limit);

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

export async function getDashboardForUser(
  userId: string,
  timeZone: string,
  now: Date = new Date(),
): Promise<DashboardData> {
  const docs = await TaskModel.find({
    userId: new Types.ObjectId(userId),
    deletedAt: null,
  }).lean();

  const counts = computeDashboardCounts(
    docs.map((doc) => ({ dueAt: doc.dueAt, status: doc.status })),
    timeZone,
    now,
  );

  const dtos = await mapTaskDtos(userId, timeZone, docs, now);

  const overdueTasks = sortTasks(
    dtos.filter((t) => t.deadlineCondition === 'overdue'),
    'dueAt',
    'asc',
  );
  const dueTodayTasks = sortTasks(
    dtos.filter((t) => t.deadlineCondition === 'today'),
    'dueAt',
    'asc',
  );
  const upcomingTasks = sortTasks(
    dtos.filter((t) => t.deadlineCondition === 'upcoming'),
    'dueAt',
    'asc',
  );
  const completedTasks = sortTasks(
    dtos.filter((t) => t.status === 'completed'),
    'updatedAt',
    'desc',
  ).slice(0, 10);

  return {
    timezone: timeZone,
    todayDateKey: getCalendarDateKey(now, timeZone),
    counts,
    overdueTasks,
    dueTodayTasks,
    upcomingTasks,
    completedTasks,
  };
}

export async function updateTaskForUser(
  userId: string,
  timeZone: string,
  taskId: string,
  input: UpdateTaskRequest,
): Promise<TaskDto> {
  const objectId = assertValidTaskId(taskId);
  const ownerId = new Types.ObjectId(userId);

  const setFields: Record<string, unknown> = {};
  if (input.title !== undefined) setFields['title'] = input.title;
  if (input.description !== undefined) setFields['description'] = input.description;
  if (input.priority !== undefined) setFields['priority'] = input.priority;
  if (input.category !== undefined) setFields['category'] = input.category;
  if (input.dueAt !== undefined) setFields['dueAt'] = input.dueAt ? new Date(input.dueAt) : null;
  if (input.originalEstimateMinutes !== undefined) {
    setFields['originalEstimateMinutes'] = input.originalEstimateMinutes;
    setFields['adjustedEstimateMinutes'] = null;
    setFields['estimationFeedbackStatus'] = 'none';
    setFields['remainingEffortOverrideMinutes'] = null;
  }

  const updated = await TaskModel.findOneAndUpdate(
    {
      _id: objectId,
      userId: ownerId,
      deletedAt: null,
      version: input.version,
    },
    {
      $set: setFields,
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    const existing = await TaskModel.findOne({
      _id: objectId,
      userId: ownerId,
      deletedAt: null,
    })
      .select('_id')
      .lean();

    if (existing) {
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'Task version conflict; please refresh and retry',
      });
    }

    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Task not found',
    });
  }

  const [dto] = await mapTaskDtos(userId, timeZone, [updated]);
  return dto!;
}

async function transitionTaskStatus(
  userId: string,
  timeZone: string,
  taskId: string,
  targetStatus: 'pending' | 'completed',
  expectedVersion?: number,
): Promise<TaskDto> {
  const objectId = assertValidTaskId(taskId);
  const ownerId = new Types.ObjectId(userId);
  const now = new Date();

  if (targetStatus === 'completed') {
    const dependencyNodes = await loadUserDependencyNodes(userId);
    const analysis = analyzeTaskDependencies(dependencyNodes, taskId);
    if (analysis.isBlocked) {
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: `Task is blocked: ${analysis.blockingReasons[0] ?? 'unresolved prerequisites'}`,
      });
    }
  }

  const filter: Record<string, unknown> = {
    _id: objectId,
    userId: ownerId,
    deletedAt: null,
  };
  if (expectedVersion !== undefined) {
    filter['version'] = expectedVersion;
  }

  const updated = await TaskModel.findOneAndUpdate(
    filter,
    {
      $set: {
        status: targetStatus,
        completedAt: targetStatus === 'completed' ? now : null,
      },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    if (expectedVersion !== undefined) {
      const existing = await TaskModel.findOne({
        _id: objectId,
        userId: ownerId,
        deletedAt: null,
      })
        .select('_id')
        .lean();

      if (existing) {
        throw new AppError({
          statusCode: 409,
          code: 'CONFLICT',
          message: 'Task version conflict; please refresh and retry',
        });
      }
    }

    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Task not found',
    });
  }

  if (targetStatus === 'completed') {
    await recordTaskCompletionReward(
      userId,
      updated._id.toString(),
      updated.title,
      (updated.dependsOnTaskIds ?? []).length > 0,
      timeZone,
      now,
    );
  }

  const [dto] = await mapTaskDtos(userId, timeZone, [updated], now);
  return dto!;
}

export async function completeTaskForUser(
  userId: string,
  timeZone: string,
  taskId: string,
  expectedVersion?: number,
): Promise<TaskDto> {
  return transitionTaskStatus(userId, timeZone, taskId, 'completed', expectedVersion);
}

export async function reopenTaskForUser(
  userId: string,
  timeZone: string,
  taskId: string,
  expectedVersion?: number,
): Promise<TaskDto> {
  return transitionTaskStatus(userId, timeZone, taskId, 'pending', expectedVersion);
}

export async function softDeleteTaskForUser(
  userId: string,
  taskId: string,
  expectedVersion?: number,
): Promise<{ deletedId: string }> {
  const objectId = assertValidTaskId(taskId);
  const ownerId = new Types.ObjectId(userId);

  const filter: Record<string, unknown> = {
    _id: objectId,
    userId: ownerId,
    deletedAt: null,
  };
  if (expectedVersion !== undefined) {
    filter['version'] = expectedVersion;
  }

  const deleted = await TaskModel.findOneAndUpdate(
    filter,
    {
      $set: { deletedAt: new Date() },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!deleted) {
    if (expectedVersion !== undefined) {
      const existing = await TaskModel.findOne({
        _id: objectId,
        userId: ownerId,
        deletedAt: null,
      })
        .select('_id')
        .lean();

      if (existing) {
        throw new AppError({
          statusCode: 409,
          code: 'CONFLICT',
          message: 'Task version conflict; please refresh and retry',
        });
      }
    }

    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Task not found',
    });
  }

  return { deletedId: deleted._id.toString() };
}

export async function acceptTaskEstimationForUser(
  userId: string,
  timeZone: string,
  taskId: string,
  input: AcceptTaskEstimationRequest,
): Promise<TaskDto> {
  const objectId = assertValidTaskId(taskId);
  const ownerId = new Types.ObjectId(userId);
  const { suggestedMinutes } = await computeSuggestedMinutesForTask(userId, taskId);
  const acceptedMinutes = input.acceptedMinutes ?? suggestedMinutes;

  const updated = await TaskModel.findOneAndUpdate(
    { _id: objectId, userId: ownerId, deletedAt: null, version: input.version },
    {
      $set: {
        adjustedEstimateMinutes: acceptedMinutes,
        estimationFeedbackStatus: 'accepted',
        remainingEffortOverrideMinutes: null,
      },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    const existing = await TaskModel.findOne({ _id: objectId, userId: ownerId, deletedAt: null })
      .select('_id')
      .lean();
    if (existing) {
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'Task version conflict; please refresh and retry',
      });
    }
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
  }

  const [dto] = await mapTaskDtos(userId, timeZone, [updated]);
  return dto!;
}

export async function dismissTaskEstimationForUser(
  userId: string,
  timeZone: string,
  taskId: string,
  version: number,
): Promise<TaskDto> {
  const objectId = assertValidTaskId(taskId);
  const ownerId = new Types.ObjectId(userId);

  const updated = await TaskModel.findOneAndUpdate(
    { _id: objectId, userId: ownerId, deletedAt: null, version },
    {
      $set: {
        adjustedEstimateMinutes: null,
        estimationFeedbackStatus: 'dismissed',
      },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    const existing = await TaskModel.findOne({ _id: objectId, userId: ownerId, deletedAt: null })
      .select('_id')
      .lean();
    if (existing) {
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'Task version conflict; please refresh and retry',
      });
    }
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
  }

  const [dto] = await mapTaskDtos(userId, timeZone, [updated]);
  return dto!;
}

export async function reviseTaskRemainingEffortForUser(
  userId: string,
  timeZone: string,
  taskId: string,
  input: ReviseRemainingEffortRequest,
): Promise<TaskDto> {
  const objectId = assertValidTaskId(taskId);
  const ownerId = new Types.ObjectId(userId);

  const updated = await TaskModel.findOneAndUpdate(
    { _id: objectId, userId: ownerId, deletedAt: null, version: input.version },
    {
      $set: {
        remainingEffortOverrideMinutes: input.remainingEffortMinutes,
      },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    const existing = await TaskModel.findOne({ _id: objectId, userId: ownerId, deletedAt: null })
      .select('_id')
      .lean();
    if (existing) {
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'Task version conflict; please refresh and retry',
      });
    }
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
  }

  const [dto] = await mapTaskDtos(userId, timeZone, [updated]);
  return dto!;
}
