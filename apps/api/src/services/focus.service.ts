import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import type {
  ActiveFocusSessionData,
  DailyFocusStatsData,
  FinishFocusSessionRequest,
  FocusSessionListQuery,
  LogManualEffortRequest,
  PaginationMeta,
  PomodoroConfig,
  StartFocusSessionRequest,
  TaskEffortSummaryData,
  WorkSessionDto,
} from '@sowen/contracts';
import {
  computePomodoroNextInterval,
  computeWorkSessionSnapshot,
  getCalendarDateKey,
} from '@sowen/domain';
import { AppError } from '../errors/AppError.js';
import { TaskModel } from '../models/Task.model.js';
import { UserModel } from '../models/User.model.js';
import { WorkSessionModel, type WorkSessionDocument } from '../models/WorkSession.model.js';
import { recordFocusCompletionReward } from './gamification.service.js';

const DEFAULT_POMODORO_CONFIG: PomodoroConfig = {
  workDurationMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  intervalsBeforeLongBreak: 4,
};

function assertValidObjectId(id: string, message: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message,
    });
  }
  return new Types.ObjectId(id);
}

async function resolveOwnedTask(
  userId: string,
  taskId: string | null | undefined,
): Promise<{ id: Types.ObjectId; title: string; originalEstimateMinutes: number | null } | null> {
  if (!taskId) {
    return null;
  }

  const taskObjectId = assertValidObjectId(taskId, 'Task not found');
  const task = await TaskModel.findOne({
    _id: taskObjectId,
    userId: new Types.ObjectId(userId),
    deletedAt: null,
  })
    .select('_id title originalEstimateMinutes')
    .lean();

  if (!task) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Task not found',
    });
  }

  return {
    id: task._id,
    title: task.title,
    originalEstimateMinutes: task.originalEstimateMinutes,
  };
}

async function loadTaskTitlesMap(
  userId: string,
  taskIds: Types.ObjectId[],
): Promise<Map<string, string>> {
  const uniqueIds = Array.from(new Set(taskIds.map((id) => id.toString()))).map(
    (id) => new Types.ObjectId(id),
  );
  if (uniqueIds.length === 0) {
    return new Map();
  }

  const tasks = await TaskModel.find({
    _id: { $in: uniqueIds },
    userId: new Types.ObjectId(userId),
  })
    .select('_id title')
    .lean();

  const map = new Map<string, string>();
  for (const t of tasks) {
    map.set(t._id.toString(), t.title);
  }
  return map;
}

export function toWorkSessionDto(
  session: Pick<
    WorkSessionDocument,
    | '_id'
    | 'clientUuid'
    | 'taskId'
    | 'mode'
    | 'status'
    | 'pomodoroPhase'
    | 'completedWorkIntervals'
    | 'pomodoroConfig'
    | 'plannedDurationSeconds'
    | 'startedAt'
    | 'currentIntervalStartedAt'
    | 'pausedAt'
    | 'accumulatedPausedMs'
    | 'accumulatedActiveSeconds'
    | 'endedAt'
    | 'actualEffortSeconds'
    | 'completionReason'
    | 'notes'
    | 'version'
    | 'createdAt'
    | 'updatedAt'
  >,
  taskTitle: string | null,
): WorkSessionDto {
  return {
    id: session._id.toString(),
    clientUuid: session.clientUuid,
    taskId: session.taskId ? session.taskId.toString() : null,
    taskTitle,
    mode: session.mode,
    status: session.status,
    pomodoroPhase: session.pomodoroPhase,
    completedWorkIntervals: session.completedWorkIntervals,
    pomodoroConfig: session.pomodoroConfig
      ? {
          workDurationMinutes: session.pomodoroConfig.workDurationMinutes,
          shortBreakMinutes: session.pomodoroConfig.shortBreakMinutes,
          longBreakMinutes: session.pomodoroConfig.longBreakMinutes,
          intervalsBeforeLongBreak: session.pomodoroConfig.intervalsBeforeLongBreak,
        }
      : null,
    plannedDurationSeconds: session.plannedDurationSeconds,
    startedAt: session.startedAt.toISOString(),
    currentIntervalStartedAt: session.currentIntervalStartedAt.toISOString(),
    pausedAt: session.pausedAt ? session.pausedAt.toISOString() : null,
    accumulatedPausedMs: session.accumulatedPausedMs,
    accumulatedActiveSeconds: session.accumulatedActiveSeconds,
    endedAt: session.endedAt ? session.endedAt.toISOString() : null,
    actualEffortSeconds: session.actualEffortSeconds,
    actualEffortMinutes: Math.round(session.actualEffortSeconds / 60),
    completionReason: session.completionReason,
    notes: session.notes,
    version: session.version,
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString(),
  };
}

export async function startFocusSession(
  userId: string,
  input: StartFocusSessionRequest,
  now: Date = new Date(),
): Promise<WorkSessionDto> {
  const ownedTask = await resolveOwnedTask(userId, input.taskId);
  const clientUuid = input.clientUuid ?? randomUUID();

  let pomodoroPhase: 'work' | null = null;
  let pomodoroConfig: PomodoroConfig | null = null;
  let plannedDurationSeconds: number | null = null;

  if (input.mode === 'pomodoro') {
    pomodoroPhase = 'work';
    pomodoroConfig = input.pomodoroConfig ?? DEFAULT_POMODORO_CONFIG;
    plannedDurationSeconds = pomodoroConfig.workDurationMinutes * 60;
  } else if (input.mode === 'deep_work') {
    plannedDurationSeconds = (input.plannedDurationMinutes ?? 60) * 60;
  }

  try {
    const created = await WorkSessionModel.create({
      clientUuid,
      userId: new Types.ObjectId(userId),
      taskId: ownedTask ? ownedTask.id : null,
      mode: input.mode,
      status: 'active',
      pomodoroPhase,
      completedWorkIntervals: 0,
      pomodoroConfig,
      plannedDurationSeconds,
      startedAt: now,
      currentIntervalStartedAt: now,
      pausedAt: null,
      accumulatedPausedMs: 0,
      accumulatedActiveSeconds: 0,
      endedAt: null,
      actualEffortSeconds: 0,
      completionReason: null,
      notes: input.notes,
      version: 1,
    });

    return toWorkSessionDto(created, ownedTask ? ownedTask.title : null);
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: number }).code === 11000
    ) {
      const keyPattern = (err as { keyPattern?: Record<string, unknown> }).keyPattern;
      if (keyPattern && 'clientUuid' in keyPattern) {
        throw new AppError({
          statusCode: 409,
          code: 'CONFLICT',
          message: 'A work session with this client identifier already exists',
        });
      }
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'You already have an active or paused focus session',
      });
    }
    throw err;
  }
}

export async function getActiveFocusSession(
  userId: string,
  now: Date = new Date(),
): Promise<ActiveFocusSessionData> {
  const active = await WorkSessionModel.findOne({
    userId: new Types.ObjectId(userId),
    status: { $in: ['active', 'paused'] },
  }).lean();

  if (!active) {
    return {
      session: null,
      serverNow: now.toISOString(),
    };
  }

  const titleMap = active.taskId
    ? await loadTaskTitlesMap(userId, [active.taskId])
    : new Map<string, string>();
  const taskTitle = active.taskId ? (titleMap.get(active.taskId.toString()) ?? null) : null;

  return {
    session: toWorkSessionDto(active, taskTitle),
    serverNow: now.toISOString(),
  };
}

export async function pauseFocusSession(
  userId: string,
  sessionId: string,
  expectedVersion: number,
  now: Date = new Date(),
): Promise<WorkSessionDto> {
  const objectId = assertValidObjectId(sessionId, 'Work session not found');
  const ownerId = new Types.ObjectId(userId);

  const updated = await WorkSessionModel.findOneAndUpdate(
    {
      _id: objectId,
      userId: ownerId,
      status: 'active',
      version: expectedVersion,
    },
    {
      $set: {
        status: 'paused',
        pausedAt: now,
      },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    const existing = await WorkSessionModel.findOne({ _id: objectId, userId: ownerId }).lean();
    if (!existing) {
      throw new AppError({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Work session not found',
      });
    }
    if (existing.status !== 'active') {
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: `Cannot pause a session in status '${existing.status}'`,
      });
    }
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Session version conflict; please refresh and retry',
    });
  }

  const owner = await UserModel.findById(ownerId).select('timezone').lean();
  await recordFocusCompletionReward(
    userId,
    updated._id.toString(),
    updated.mode,
    updated.actualEffortSeconds,
    owner?.timezone ?? 'UTC',
    now,
  );

  const titleMap = updated.taskId
    ? await loadTaskTitlesMap(userId, [updated.taskId])
    : new Map<string, string>();
  return toWorkSessionDto(
    updated,
    updated.taskId ? (titleMap.get(updated.taskId.toString()) ?? null) : null,
  );
}

export async function resumeFocusSession(
  userId: string,
  sessionId: string,
  expectedVersion: number,
  now: Date = new Date(),
): Promise<WorkSessionDto> {
  const objectId = assertValidObjectId(sessionId, 'Work session not found');
  const ownerId = new Types.ObjectId(userId);

  const existing = await WorkSessionModel.findOne({ _id: objectId, userId: ownerId }).lean();
  if (!existing) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Work session not found',
    });
  }
  if (existing.status !== 'paused' || !existing.pausedAt) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: `Cannot resume a session in status '${existing.status}'`,
    });
  }
  if (existing.version !== expectedVersion) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Session version conflict; please refresh and retry',
    });
  }

  const addedPauseMs = Math.max(0, now.getTime() - existing.pausedAt.getTime());

  const updated = await WorkSessionModel.findOneAndUpdate(
    {
      _id: objectId,
      userId: ownerId,
      status: 'paused',
      version: expectedVersion,
    },
    {
      $set: {
        status: 'active',
        pausedAt: null,
        accumulatedPausedMs: existing.accumulatedPausedMs + addedPauseMs,
      },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Session version conflict; please refresh and retry',
    });
  }

  const owner = await UserModel.findById(ownerId).select('timezone').lean();
  await recordFocusCompletionReward(
    userId,
    updated._id.toString(),
    updated.mode,
    updated.actualEffortSeconds,
    owner?.timezone ?? 'UTC',
    now,
  );

  const titleMap = updated.taskId
    ? await loadTaskTitlesMap(userId, [updated.taskId])
    : new Map<string, string>();
  return toWorkSessionDto(
    updated,
    updated.taskId ? (titleMap.get(updated.taskId.toString()) ?? null) : null,
  );
}

export async function advancePomodoroSession(
  userId: string,
  sessionId: string,
  expectedVersion: number,
  now: Date = new Date(),
): Promise<WorkSessionDto> {
  const objectId = assertValidObjectId(sessionId, 'Work session not found');
  const ownerId = new Types.ObjectId(userId);

  const existing = await WorkSessionModel.findOne({ _id: objectId, userId: ownerId }).lean();
  if (!existing) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Work session not found',
    });
  }
  if (existing.mode !== 'pomodoro' || !existing.pomodoroPhase || !existing.pomodoroConfig) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Only Pomodoro sessions support interval transitions',
    });
  }
  if (existing.status !== 'active' && existing.status !== 'paused') {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: `Cannot advance a session in status '${existing.status}'`,
    });
  }
  if (existing.version !== expectedVersion) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Session version conflict; please refresh and retry',
    });
  }

  const next = computePomodoroNextInterval(
    {
      pomodoroPhase: existing.pomodoroPhase,
      completedWorkIntervals: existing.completedWorkIntervals,
      accumulatedActiveSeconds: existing.accumulatedActiveSeconds,
      currentIntervalStartedAt: existing.currentIntervalStartedAt,
      pausedAt: existing.pausedAt,
      accumulatedPausedMs: existing.accumulatedPausedMs,
      config: existing.pomodoroConfig,
    },
    now,
  );

  const updated = await WorkSessionModel.findOneAndUpdate(
    {
      _id: objectId,
      userId: ownerId,
      status: { $in: ['active', 'paused'] },
      version: expectedVersion,
    },
    {
      $set: {
        status: 'active',
        pomodoroPhase: next.nextPhase,
        plannedDurationSeconds: next.nextPlannedDurationSeconds,
        completedWorkIntervals: next.nextCompletedWorkIntervals,
        accumulatedActiveSeconds: next.nextAccumulatedActiveSeconds,
        currentIntervalStartedAt: now,
        pausedAt: null,
        accumulatedPausedMs: 0,
      },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Session version conflict; please refresh and retry',
    });
  }

  const owner = await UserModel.findById(ownerId).select('timezone').lean();
  await recordFocusCompletionReward(
    userId,
    updated._id.toString(),
    updated.mode,
    updated.actualEffortSeconds,
    owner?.timezone ?? 'UTC',
    now,
  );

  const titleMap = updated.taskId
    ? await loadTaskTitlesMap(userId, [updated.taskId])
    : new Map<string, string>();
  return toWorkSessionDto(
    updated,
    updated.taskId ? (titleMap.get(updated.taskId.toString()) ?? null) : null,
  );
}

export async function finishFocusSession(
  userId: string,
  sessionId: string,
  input: FinishFocusSessionRequest,
  now: Date = new Date(),
): Promise<WorkSessionDto> {
  const objectId = assertValidObjectId(sessionId, 'Work session not found');
  const ownerId = new Types.ObjectId(userId);

  const existing = await WorkSessionModel.findOne({ _id: objectId, userId: ownerId }).lean();
  if (!existing) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Work session not found',
    });
  }

  if (existing.status === 'completed') {
    const titleMap = existing.taskId
      ? await loadTaskTitlesMap(userId, [existing.taskId])
      : new Map<string, string>();
    return toWorkSessionDto(
      existing,
      existing.taskId ? (titleMap.get(existing.taskId.toString()) ?? null) : null,
    );
  }

  if (existing.status === 'cancelled') {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Cannot finish a cancelled session',
    });
  }

  if (existing.version !== input.version) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Session version conflict; please refresh and retry',
    });
  }

  const snapshot = computeWorkSessionSnapshot(
    {
      mode: existing.mode,
      status: existing.status,
      pomodoroPhase: existing.pomodoroPhase,
      completedWorkIntervals: existing.completedWorkIntervals,
      plannedDurationSeconds: existing.plannedDurationSeconds,
      currentIntervalStartedAt: existing.currentIntervalStartedAt,
      pausedAt: existing.pausedAt,
      accumulatedPausedMs: existing.accumulatedPausedMs,
      accumulatedActiveSeconds: existing.accumulatedActiveSeconds,
      actualEffortSeconds: existing.actualEffortSeconds,
    },
    now,
  );

  const isCompletedFull =
    existing.mode === 'stopwatch' ||
    snapshot.isIntervalComplete ||
    (existing.mode === 'pomodoro' && existing.pomodoroPhase !== 'work');

  const completionReason = isCompletedFull ? 'completed' : 'finished_early';
  const nextCompletedWorkIntervals =
    existing.mode === 'pomodoro' &&
    existing.pomodoroPhase === 'work' &&
    snapshot.isIntervalComplete
      ? existing.completedWorkIntervals + 1
      : existing.completedWorkIntervals;

  const updated = await WorkSessionModel.findOneAndUpdate(
    {
      _id: objectId,
      userId: ownerId,
      status: { $in: ['active', 'paused'] },
      version: input.version,
    },
    {
      $set: {
        status: 'completed',
        endedAt: now,
        pausedAt: null,
        completedWorkIntervals: nextCompletedWorkIntervals,
        actualEffortSeconds: snapshot.authoritativeEffortSeconds,
        completionReason,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    const raced = await WorkSessionModel.findOne({ _id: objectId, userId: ownerId }).lean();
    if (raced && raced.status === 'completed') {
      const titleMap = raced.taskId
        ? await loadTaskTitlesMap(userId, [raced.taskId])
        : new Map<string, string>();
      return toWorkSessionDto(
        raced,
        raced.taskId ? (titleMap.get(raced.taskId.toString()) ?? null) : null,
      );
    }
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Session version conflict; please refresh and retry',
    });
  }

  const owner = await UserModel.findById(ownerId).select('timezone').lean();
  await recordFocusCompletionReward(
    userId,
    updated._id.toString(),
    updated.mode,
    updated.actualEffortSeconds,
    owner?.timezone ?? 'UTC',
    now,
  );

  const titleMap = updated.taskId
    ? await loadTaskTitlesMap(userId, [updated.taskId])
    : new Map<string, string>();
  return toWorkSessionDto(
    updated,
    updated.taskId ? (titleMap.get(updated.taskId.toString()) ?? null) : null,
  );
}

export async function cancelFocusSession(
  userId: string,
  sessionId: string,
  expectedVersion: number,
  now: Date = new Date(),
): Promise<WorkSessionDto> {
  const objectId = assertValidObjectId(sessionId, 'Work session not found');
  const ownerId = new Types.ObjectId(userId);

  const existing = await WorkSessionModel.findOne({ _id: objectId, userId: ownerId }).lean();
  if (!existing) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Work session not found',
    });
  }

  if (existing.status === 'cancelled') {
    const titleMap = existing.taskId
      ? await loadTaskTitlesMap(userId, [existing.taskId])
      : new Map<string, string>();
    return toWorkSessionDto(
      existing,
      existing.taskId ? (titleMap.get(existing.taskId.toString()) ?? null) : null,
    );
  }

  if (existing.status === 'completed') {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Cannot cancel a completed session',
    });
  }

  if (existing.version !== expectedVersion) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Session version conflict; please refresh and retry',
    });
  }

  const updated = await WorkSessionModel.findOneAndUpdate(
    {
      _id: objectId,
      userId: ownerId,
      status: { $in: ['active', 'paused'] },
      version: expectedVersion,
    },
    {
      $set: {
        status: 'cancelled',
        endedAt: now,
        pausedAt: null,
        actualEffortSeconds: 0,
        completionReason: 'cancelled',
      },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Session version conflict; please refresh and retry',
    });
  }

  const owner = await UserModel.findById(ownerId).select('timezone').lean();
  await recordFocusCompletionReward(
    userId,
    updated._id.toString(),
    updated.mode,
    updated.actualEffortSeconds,
    owner?.timezone ?? 'UTC',
    now,
  );

  const titleMap = updated.taskId
    ? await loadTaskTitlesMap(userId, [updated.taskId])
    : new Map<string, string>();
  return toWorkSessionDto(
    updated,
    updated.taskId ? (titleMap.get(updated.taskId.toString()) ?? null) : null,
  );
}

export async function logManualEffort(
  userId: string,
  input: LogManualEffortRequest,
  now: Date = new Date(),
): Promise<WorkSessionDto> {
  const workedAt = new Date(input.workedAt);
  if (Number.isNaN(workedAt.getTime())) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid work timestamp',
    });
  }

  if (workedAt.getTime() > now.getTime()) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Manual work timestamp cannot be in the future',
    });
  }

  const ownedTask = await resolveOwnedTask(userId, input.taskId);
  const clientUuid = input.clientUuid ?? randomUUID();
  const actualEffortSeconds = input.durationMinutes * 60;
  const startedAt = new Date(workedAt.getTime() - actualEffortSeconds * 1000);

  try {
    const created = await WorkSessionModel.create({
      clientUuid,
      userId: new Types.ObjectId(userId),
      taskId: ownedTask ? ownedTask.id : null,
      mode: 'manual',
      status: 'completed',
      pomodoroPhase: null,
      completedWorkIntervals: 0,
      pomodoroConfig: null,
      plannedDurationSeconds: actualEffortSeconds,
      startedAt,
      currentIntervalStartedAt: startedAt,
      pausedAt: null,
      accumulatedPausedMs: 0,
      accumulatedActiveSeconds: actualEffortSeconds,
      endedAt: workedAt,
      actualEffortSeconds,
      completionReason: 'manual_entry',
      notes: input.notes,
      version: 1,
    });

    return toWorkSessionDto(created, ownedTask ? ownedTask.title : null);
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
        message: 'A work session with this client identifier already exists',
      });
    }
    throw err;
  }
}

export async function listFocusSessions(
  userId: string,
  query: FocusSessionListQuery,
): Promise<{ items: WorkSessionDto[]; pagination: PaginationMeta }> {
  const filter: Record<string, unknown> = {
    userId: new Types.ObjectId(userId),
  };

  if (query.taskId) {
    filter['taskId'] = assertValidObjectId(query.taskId, 'Task not found');
  }
  if (query.mode) {
    filter['mode'] = query.mode;
  }
  if (query.status) {
    filter['status'] = query.status;
  }

  const total = await WorkSessionModel.countDocuments(filter);
  const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
  const skip = (query.page - 1) * query.limit;

  const docs = await WorkSessionModel.find(filter)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(query.limit)
    .lean();

  const taskIds = docs
    .map((d) => d.taskId)
    .filter((id): id is Types.ObjectId => id !== null);
  const titleMap = await loadTaskTitlesMap(userId, taskIds);

  const items = docs.map((doc) =>
    toWorkSessionDto(doc, doc.taskId ? (titleMap.get(doc.taskId.toString()) ?? null) : null),
  );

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

export async function getDailyFocusStats(
  userId: string,
  timeZone: string,
  now: Date = new Date(),
): Promise<DailyFocusStatsData> {
  const todayDateKey = getCalendarDateKey(now, timeZone);
  const windowStart = new Date(now.getTime() - 48 * 60 * 60 * 1000);

  const completed = await WorkSessionModel.find({
    userId: new Types.ObjectId(userId),
    status: 'completed',
    endedAt: { $gte: windowStart, $lte: now },
  })
    .select('endedAt actualEffortSeconds')
    .lean();

  let totalFocusSeconds = 0;
  let completedSessionCount = 0;

  for (const session of completed) {
    if (!session.endedAt) continue;
    const sessionDayKey = getCalendarDateKey(session.endedAt, timeZone);
    if (sessionDayKey === todayDateKey) {
      totalFocusSeconds += session.actualEffortSeconds;
      completedSessionCount += 1;
    }
  }

  return {
    timezone: timeZone,
    todayDateKey,
    totalFocusSeconds,
    totalFocusMinutes: Math.round(totalFocusSeconds / 60),
    completedSessionCount,
  };
}

export async function getTaskEffortSummary(
  userId: string,
  taskId: string,
): Promise<TaskEffortSummaryData> {
  const ownedTask = await resolveOwnedTask(userId, taskId);
  if (!ownedTask) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Task not found',
    });
  }

  const ownerObjectId = new Types.ObjectId(userId);
  const [agg] = await WorkSessionModel.aggregate<{
    totalSeconds: number;
    sessionCount: number;
  }>([
    {
      $match: {
        userId: ownerObjectId,
        taskId: ownedTask.id,
        status: 'completed',
      },
    },
    {
      $group: {
        _id: '$taskId',
        totalSeconds: { $sum: '$actualEffortSeconds' },
        sessionCount: { $sum: 1 },
      },
    },
  ]);

  const recentDocs = await WorkSessionModel.find({
    userId: ownerObjectId,
    taskId: ownedTask.id,
    status: 'completed',
  })
    .sort({ endedAt: -1 })
    .limit(10)
    .lean();

  const actualEffortSeconds = agg?.totalSeconds ?? 0;

  return {
    taskId: ownedTask.id.toString(),
    taskTitle: ownedTask.title,
    originalEstimateMinutes: ownedTask.originalEstimateMinutes,
    actualEffortSeconds,
    actualEffortMinutes: Math.round(actualEffortSeconds / 60),
    completedSessionCount: agg?.sessionCount ?? 0,
    recentSessions: recentDocs.map((doc) => toWorkSessionDto(doc, ownedTask.title)),
  };
}
