import { randomUUID } from 'node:crypto';
import mongoose, { Types, type ClientSession } from 'mongoose';
import type {
  CreatePlannedBlockRequest,
  PlannedBlockDto,
  SuggestedScheduleData,
  TaskRecommendationDto,
  UpdatePlannedBlockRequest,
} from '@sowen/contracts';
import {
  expandAvailableSlots,
  generateSuggestedSchedule,
  rankTaskRecommendations,
} from '@sowen/domain';
import { AppError } from '../errors/AppError.js';
import { PlannedBlockModel, type PlannedBlockDocument } from '../models/PlannedBlock.model.js';
import { TaskModel } from '../models/Task.model.js';
import {
  computeUserFeasibilityReport,
  getAvailabilityPolicy,
  listAvailabilityExceptions,
} from './availability.service.js';
import { listTasksForUser } from './task.service.js';

export async function listApprovedOccupiedIntervals(
  userId: string,
  from: Date,
): Promise<Array<{ startAt: Date; endAt: Date }>> {
  const blocks = await PlannedBlockModel.find({
    userId: new Types.ObjectId(userId),
    endAt: { $gt: from },
  })
    .select('startAt endAt')
    .sort({ startAt: 1 })
    .lean();

  return blocks.map((b) => ({ startAt: b.startAt, endAt: b.endAt }));
}

function toPlannedBlockDto(
  block: Pick<
    PlannedBlockDocument,
    | '_id'
    | 'clientUuid'
    | 'taskId'
    | 'startAt'
    | 'endAt'
    | 'source'
    | 'notes'
    | 'version'
    | 'createdAt'
    | 'updatedAt'
  >,
  taskTitle: string,
): PlannedBlockDto {
  return {
    id: block._id.toString(),
    clientUuid: block.clientUuid,
    taskId: block.taskId.toString(),
    taskTitle,
    startAt: block.startAt.toISOString(),
    endAt: block.endAt.toISOString(),
    durationMinutes: Math.max(
      1,
      Math.round((block.endAt.getTime() - block.startAt.getTime()) / 60_000),
    ),
    source: block.source,
    notes: block.notes,
    version: block.version,
    createdAt: block.createdAt.toISOString(),
    updatedAt: block.updatedAt.toISOString(),
  };
}

async function loadOwnedTaskTitles(
  userId: string,
  taskIds: Types.ObjectId[],
): Promise<Map<string, string>> {
  if (taskIds.length === 0) return new Map();
  const tasks = await TaskModel.find({
    _id: { $in: taskIds },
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

export async function getTaskRecommendationsForUser(
  userId: string,
  timeZone: string,
  now: Date = new Date(),
): Promise<TaskRecommendationDto[]> {
  const [policy, exceptions, occupied, taskList] = await Promise.all([
    getAvailabilityPolicy(userId),
    listAvailabilityExceptions(userId),
    listApprovedOccupiedIntervals(userId, now),
    listTasksForUser(userId, timeZone, {
      status: 'pending',
      sortBy: 'dueAt',
      sortOrder: 'asc',
      page: 1,
      limit: 100,
    }),
  ]);

  const slots = expandAvailableSlots(policy, exceptions, occupied, timeZone, now, 14);
  const feasibility = await computeUserFeasibilityReport(
    userId,
    timeZone,
    14,
    now,
    occupied,
  );
  const feasMap = new Map(
    feasibility.taskEvaluations.map((e) => [e.taskId, e.feasibilityStatus]),
  );

  return rankTaskRecommendations(
    taskList.items.map((t) => ({
      id: t.id,
      title: t.title,
      category: t.category,
      priority: t.priority,
      status: t.status,
      dueAt: t.dueAt ? new Date(t.dueAt) : null,
      remainingEffortMinutes: t.estimation.remainingEffortMinutes,
      effectiveEstimateMinutes: t.estimation.effectiveEstimateMinutes,
      actualEffortMinutes: t.actualEffortMinutes,
      isBlocked: t.dependencies.isBlocked,
      downstreamCount: t.dependencies.downstreamCount,
      dependsOnTaskIds: t.dependencies.dependsOnTaskIds,
      ...(feasMap.has(t.id) ? { feasibilityStatus: feasMap.get(t.id)! } : {}),
    })),
    slots,
    now,
  );
}

export async function getSuggestedScheduleForUser(
  userId: string,
  timeZone: string,
  horizonDays: number = 7,
  now: Date = new Date(),
): Promise<SuggestedScheduleData> {
  const [policy, exceptions, occupied, taskList] = await Promise.all([
    getAvailabilityPolicy(userId),
    listAvailabilityExceptions(userId),
    listApprovedOccupiedIntervals(userId, now),
    listTasksForUser(userId, timeZone, {
      status: 'pending',
      sortBy: 'dueAt',
      sortOrder: 'asc',
      page: 1,
      limit: 100,
    }),
  ]);

  const slots = expandAvailableSlots(
    policy,
    exceptions,
    occupied,
    timeZone,
    now,
    horizonDays,
  );
  const recommendations = await getTaskRecommendationsForUser(userId, timeZone, now);

  return generateSuggestedSchedule(
    taskList.items.map((t) => ({
      id: t.id,
      title: t.title,
      category: t.category,
      priority: t.priority,
      status: t.status,
      dueAt: t.dueAt ? new Date(t.dueAt) : null,
      remainingEffortMinutes: t.estimation.remainingEffortMinutes,
      effectiveEstimateMinutes: t.estimation.effectiveEstimateMinutes,
      actualEffortMinutes: t.actualEffortMinutes,
      isBlocked: t.dependencies.isBlocked,
      downstreamCount: t.dependencies.downstreamCount,
      dependsOnTaskIds: t.dependencies.dependsOnTaskIds,
    })),
    recommendations,
    slots,
    policy.defaultBreakMinutes,
  );
}

export async function listApprovedPlannedBlocks(userId: string): Promise<PlannedBlockDto[]> {
  const blocks = await PlannedBlockModel.find({
    userId: new Types.ObjectId(userId),
  })
    .sort({ startAt: 1 })
    .lean();

  const titleMap = await loadOwnedTaskTitles(
    userId,
    blocks.map((b) => b.taskId),
  );

  return blocks.map((b) =>
    toPlannedBlockDto(b, titleMap.get(b.taskId.toString()) ?? 'Task'),
  );
}

async function assertNoOverlapAndOwnedTask(
  userId: string,
  taskId: string,
  startAt: Date,
  endAt: Date,
  excludeBlockId?: Types.ObjectId,
  session?: ClientSession,
): Promise<string> {
  if (!Types.ObjectId.isValid(taskId)) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
  }
  const ownerId = new Types.ObjectId(userId);
  const taskQuery = TaskModel.findOne({
    _id: new Types.ObjectId(taskId),
    userId: ownerId,
    deletedAt: null,
  }).select('_id title');
  if (session) taskQuery.session(session);
  const task = await taskQuery.lean();

  if (!task) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
  }

  const overlapFilter: Record<string, unknown> = {
    userId: ownerId,
    startAt: { $lt: endAt },
    endAt: { $gt: startAt },
  };
  if (excludeBlockId) {
    overlapFilter['_id'] = { $ne: excludeBlockId };
  }
  const overlapQuery = PlannedBlockModel.findOne(overlapFilter).select('_id');
  if (session) overlapQuery.session(session);
  const overlap = await overlapQuery.lean();

  if (overlap) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Work block overlaps with an existing approved work block',
    });
  }

  return task.title;
}

export async function createApprovedPlannedBlock(
  userId: string,
  input: CreatePlannedBlockRequest,
): Promise<PlannedBlockDto> {
  const startAt = new Date(input.startAt);
  const endAt = new Date(input.endAt);
  const taskTitle = await assertNoOverlapAndOwnedTask(userId, input.taskId, startAt, endAt);
  const clientUuid = input.clientUuid ?? randomUUID();

  try {
    const created = await PlannedBlockModel.create({
      clientUuid,
      userId: new Types.ObjectId(userId),
      taskId: new Types.ObjectId(input.taskId),
      startAt,
      endAt,
      source: input.source,
      notes: input.notes,
      version: 1,
    });
    return toPlannedBlockDto(created, taskTitle);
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
        message: 'A planned block with this client identifier already exists',
      });
    }
    throw err;
  }
}

export async function createApprovedPlannedBlocksBatch(
  userId: string,
  blocks: readonly CreatePlannedBlockRequest[],
): Promise<PlannedBlockDto[]> {
  // Check pairwise overlaps inside the batch first
  const sorted = [...blocks]
    .map((b) => ({
      ...b,
      startMs: Date.parse(b.startAt),
      endMs: Date.parse(b.endAt),
    }))
    .sort((a, b) => a.startMs - b.startMs);

  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i - 1]!.endMs > sorted[i]!.startMs) {
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'Suggested blocks within batch overlap each other',
      });
    }
  }

  const session = await mongoose.startSession();
  try {
    let createdDtos: PlannedBlockDto[] = [];
    await session.withTransaction(async () => {
      const results: PlannedBlockDto[] = [];
      for (const item of blocks) {
        const startAt = new Date(item.startAt);
        const endAt = new Date(item.endAt);
        const taskTitle = await assertNoOverlapAndOwnedTask(
          userId,
          item.taskId,
          startAt,
          endAt,
          undefined,
          session,
        );
        const [doc] = await PlannedBlockModel.create(
          [
            {
              clientUuid: item.clientUuid ?? randomUUID(),
              userId: new Types.ObjectId(userId),
              taskId: new Types.ObjectId(item.taskId),
              startAt,
              endAt,
              source: item.source,
              notes: item.notes,
              version: 1,
            },
          ],
          { session },
        );
        results.push(toPlannedBlockDto(doc!, taskTitle));
      }
      createdDtos = results;
    });
    return createdDtos;
  } finally {
    await session.endSession();
  }
}

export async function updateApprovedPlannedBlock(
  userId: string,
  blockId: string,
  input: UpdatePlannedBlockRequest,
): Promise<PlannedBlockDto> {
  if (!Types.ObjectId.isValid(blockId)) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Planned block not found' });
  }
  const objectId = new Types.ObjectId(blockId);
  const ownerId = new Types.ObjectId(userId);

  const existing = await PlannedBlockModel.findOne({ _id: objectId, userId: ownerId }).lean();
  if (!existing) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Planned block not found' });
  }

  const nextStart = input.startAt ? new Date(input.startAt) : existing.startAt;
  const nextEnd = input.endAt ? new Date(input.endAt) : existing.endAt;
  if (nextEnd.getTime() <= nextStart.getTime()) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Block end time must be after start time',
    });
  }

  const taskTitle = await assertNoOverlapAndOwnedTask(
    userId,
    existing.taskId.toString(),
    nextStart,
    nextEnd,
    objectId,
  );

  const updated = await PlannedBlockModel.findOneAndUpdate(
    { _id: objectId, userId: ownerId, version: input.version },
    {
      $set: {
        startAt: nextStart,
        endAt: nextEnd,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Block version conflict; please refresh and retry',
    });
  }

  return toPlannedBlockDto(updated, taskTitle);
}

export async function deleteApprovedPlannedBlock(
  userId: string,
  blockId: string,
): Promise<{ deletedId: string }> {
  if (!Types.ObjectId.isValid(blockId)) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Planned block not found' });
  }

  const deleted = await PlannedBlockModel.findOneAndDelete({
    _id: new Types.ObjectId(blockId),
    userId: new Types.ObjectId(userId),
  }).lean();

  if (!deleted) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Planned block not found' });
  }

  return { deletedId: deleted._id.toString() };
}
