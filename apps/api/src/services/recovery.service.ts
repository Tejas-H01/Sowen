import { randomUUID } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import type { ApplyRecoveryActionRequest, OverdueRecoveryReportDto } from '@sowen/contracts';
import { analyzeOverdueRecovery, expandAvailableSlots } from '@sowen/domain';
import { AppError } from '../errors/AppError.js';
import { TaskModel } from '../models/Task.model.js';
import { getAvailabilityPolicy, listAvailabilityExceptions } from './availability.service.js';
import {
  createApprovedPlannedBlock,
  listApprovedOccupiedIntervals,
} from './planner.service.js';
import {
  listTasksForUser,
  reviseTaskRemainingEffortForUser,
  updateTaskForUser,
} from './task.service.js';

export async function getOverdueRecoveryForUser(
  userId: string,
  timeZone: string,
  now: Date = new Date(),
): Promise<OverdueRecoveryReportDto> {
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

  const slots = expandAvailableSlots(policy, exceptions, occupied, timeZone, now, 7);

  return analyzeOverdueRecovery(
    taskList.items.map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      status: t.status,
      dueAt: t.dueAt ? new Date(t.dueAt) : null,
      remainingEffortMinutes: t.estimation.remainingEffortMinutes,
      isOverEstimate: t.estimation.isOverEstimate,
      isBlocked: t.dependencies.isBlocked,
      blockingReasons: t.dependencies.blockingReasons,
      version: t.version,
    })),
    slots,
    now,
  );
}

export async function applyRecoveryActionForUser(
  userId: string,
  timeZone: string,
  input: ApplyRecoveryActionRequest,
): Promise<{ appliedAction: ApplyRecoveryActionRequest['action'] }> {
  if (!Types.ObjectId.isValid(input.taskId)) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
  }

  if (input.action === 'reschedule') {
    await updateTaskForUser(userId, timeZone, input.taskId, {
      version: input.version,
      dueAt: input.dueAt,
    });
    return { appliedAction: 'reschedule' };
  }

  if (input.action === 'reprioritize') {
    await updateTaskForUser(userId, timeZone, input.taskId, {
      version: input.version,
      priority: input.priority,
    });
    return { appliedAction: 'reprioritize' };
  }

  if (input.action === 'revise_remaining') {
    await reviseTaskRemainingEffortForUser(userId, timeZone, input.taskId, {
      version: input.version,
      remainingEffortMinutes: input.remainingEffortMinutes,
    });
    return { appliedAction: 'revise_remaining' };
  }

  if (input.action === 'allocate_block') {
    // Verify task version/ownership first
    const task = await TaskModel.findOne({
      _id: new Types.ObjectId(input.taskId),
      userId: new Types.ObjectId(userId),
      deletedAt: null,
    })
      .select('version')
      .lean();
    if (!task) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
    }
    if (task.version !== input.version) {
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'Task version conflict; please refresh and retry',
      });
    }
    await createApprovedPlannedBlock(userId, {
      taskId: input.taskId,
      startAt: input.startAt,
      endAt: input.endAt,
      source: 'suggested',
      notes: 'Overdue recovery block',
    });
    return { appliedAction: 'allocate_block' };
  }

  // action === 'split': update original task to first part & create remaining parts transactionally
  const ownerId = new Types.ObjectId(userId);
  const taskObjectId = new Types.ObjectId(input.taskId);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const parent = await TaskModel.findOne({
        _id: taskObjectId,
        userId: ownerId,
        deletedAt: null,
      })
        .session(session)
        .lean();

      if (!parent) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
      }
      if (parent.version !== input.version) {
        throw new AppError({
          statusCode: 409,
          code: 'CONFLICT',
          message: 'Task version conflict; please refresh and retry',
        });
      }

      const [firstPart, ...restParts] = input.subtasks;
      const updatedParent = await TaskModel.findOneAndUpdate(
        { _id: taskObjectId, userId: ownerId, deletedAt: null, version: input.version },
        {
          $set: {
            title: firstPart!.title,
            originalEstimateMinutes: firstPart!.estimateMinutes,
            adjustedEstimateMinutes: null,
            remainingEffortOverrideMinutes: null,
            estimationFeedbackStatus: 'none',
          },
          $inc: { version: 1 },
        },
        { session, returnDocument: 'after' },
      ).lean();

      if (!updatedParent) {
        throw new AppError({
          statusCode: 409,
          code: 'CONFLICT',
          message: 'Task version conflict; please refresh and retry',
        });
      }

      for (const part of restParts) {
        await TaskModel.create(
          [
            {
              clientUuid: randomUUID(),
              userId: ownerId,
              title: part.title,
              description: parent.description,
              priority: parent.priority,
              category: parent.category,
              status: 'pending',
              dueAt: parent.dueAt,
              originalEstimateMinutes: part.estimateMinutes,
              completedAt: null,
              version: 1,
              deletedAt: null,
            },
          ],
          { session },
        );
      }
    });
  } finally {
    await session.endSession();
  }

  return { appliedAction: 'split' };
}
