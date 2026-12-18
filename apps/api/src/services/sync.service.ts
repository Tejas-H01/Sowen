import { Types } from 'mongoose';
import type {
  SyncOperationResultDto,
  SyncPullData,
  SyncTaskOperation,
  SyncTasksBatchResponseData,
  TaskDto,
} from '@sowen/contracts';
import { AppError } from '../errors/AppError.js';
import { SyncOperationModel } from '../models/SyncOperation.model.js';
import { TaskModel } from '../models/Task.model.js';
import {
  completeTaskForUser,
  createTaskForUser,
  getTaskForUser,
  listTasksForUser,
  reopenTaskForUser,
  softDeleteTaskForUser,
  updateTaskForUser,
} from './task.service.js';

async function recordSyncOutcome(params: {
  userId: Types.ObjectId;
  op: SyncTaskOperation;
  status: 'applied' | 'conflict' | 'rejected';
  message: string;
  resultingVersion: number | null;
}): Promise<void> {
  try {
    await SyncOperationModel.create({
      userId: params.userId,
      operationId: params.op.operationId,
      entityClientUuid: params.op.clientUuid,
      operationType: params.op.type,
      resultStatus: params.status,
      message: params.message,
      resultingVersion: params.resultingVersion,
    });
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: number }).code === 11000
    ) {
      return;
    }
    throw err;
  }
}

export async function processTaskSyncBatch(
  userId: string,
  timeZone: string,
  operations: readonly SyncTaskOperation[],
): Promise<SyncTasksBatchResponseData> {
  const ownerId = new Types.ObjectId(userId);
  const results: SyncOperationResultDto[] = [];

  for (const op of operations) {
    const existingLog = await SyncOperationModel.findOne({
      userId: ownerId,
      operationId: op.operationId,
    }).lean();

    if (existingLog) {
      const currentTaskDoc = await TaskModel.findOne({
        userId: ownerId,
        clientUuid: op.clientUuid,
        deletedAt: null,
      })
        .select('_id')
        .lean();
      const task = currentTaskDoc
        ? await getTaskForUser(userId, timeZone, currentTaskDoc._id.toString())
        : null;

      results.push({
        operationId: op.operationId,
        clientUuid: op.clientUuid,
        type: op.type,
        status: existingLog.resultStatus,
        idempotentReplay: true,
        message: existingLog.message,
        task,
      });
      continue;
    }

    if (op.type === 'create') {
      const existingByUuid = await TaskModel.findOne({
        userId: ownerId,
        clientUuid: op.clientUuid,
      })
        .select('_id deletedAt')
        .lean();

      if (existingByUuid) {
        const task =
          existingByUuid.deletedAt === null
            ? await getTaskForUser(userId, timeZone, existingByUuid._id.toString())
            : null;
        const msg = 'Task already exists for client UUID';
        await recordSyncOutcome({
          userId: ownerId,
          op,
          status: 'applied',
          message: msg,
          resultingVersion: task?.version ?? null,
        });
        results.push({
          operationId: op.operationId,
          clientUuid: op.clientUuid,
          type: op.type,
          status: 'applied',
          idempotentReplay: false,
          message: msg,
          task,
        });
        continue;
      }

      const created = await createTaskForUser(userId, timeZone, {
        ...op.payload,
        clientUuid: op.clientUuid,
      });
      const msg = 'Created task';
      await recordSyncOutcome({
        userId: ownerId,
        op,
        status: 'applied',
        message: msg,
        resultingVersion: created.version,
      });
      results.push({
        operationId: op.operationId,
        clientUuid: op.clientUuid,
        type: op.type,
        status: 'applied',
        idempotentReplay: false,
        message: msg,
        task: created,
      });
      continue;
    }

    // update / complete / reopen / delete
    const doc = await TaskModel.findOne({
      userId: ownerId,
      clientUuid: op.clientUuid,
    })
      .select('_id version deletedAt')
      .lean();

    if (!doc) {
      const msg = 'Task not found on server';
      await recordSyncOutcome({
        userId: ownerId,
        op,
        status: 'rejected',
        message: msg,
        resultingVersion: null,
      });
      results.push({
        operationId: op.operationId,
        clientUuid: op.clientUuid,
        type: op.type,
        status: 'rejected',
        idempotentReplay: false,
        message: msg,
        task: null,
      });
      continue;
    }

    if (doc.deletedAt !== null) {
      if (op.type === 'delete') {
        const msg = 'Task already deleted';
        await recordSyncOutcome({
          userId: ownerId,
          op,
          status: 'applied',
          message: msg,
          resultingVersion: doc.version,
        });
        results.push({
          operationId: op.operationId,
          clientUuid: op.clientUuid,
          type: op.type,
          status: 'applied',
          idempotentReplay: false,
          message: msg,
          task: null,
        });
        continue;
      }

      const msg = 'Task was deleted on server; conflict requires resolution';
      await recordSyncOutcome({
        userId: ownerId,
        op,
        status: 'conflict',
        message: msg,
        resultingVersion: doc.version,
      });
      results.push({
        operationId: op.operationId,
        clientUuid: op.clientUuid,
        type: op.type,
        status: 'conflict',
        idempotentReplay: false,
        message: msg,
        task: null,
      });
      continue;
    }

    const taskId = doc._id.toString();
    try {
      let resultingTask: TaskDto | null = null;
      if (op.type === 'update') {
        resultingTask = await updateTaskForUser(userId, timeZone, taskId, {
          ...op.payload,
          version: op.baseVersion,
        });
      } else if (op.type === 'complete') {
        resultingTask = await completeTaskForUser(userId, timeZone, taskId, op.baseVersion);
      } else if (op.type === 'reopen') {
        resultingTask = await reopenTaskForUser(userId, timeZone, taskId, op.baseVersion);
      } else if (op.type === 'delete') {
        await softDeleteTaskForUser(userId, taskId, op.baseVersion);
        resultingTask = null;
      }

      const msg = `Applied ${op.type}`;
      await recordSyncOutcome({
        userId: ownerId,
        op,
        status: 'applied',
        message: msg,
        resultingVersion: resultingTask?.version ?? doc.version + 1,
      });
      results.push({
        operationId: op.operationId,
        clientUuid: op.clientUuid,
        type: op.type,
        status: 'applied',
        idempotentReplay: false,
        message: msg,
        task: resultingTask,
      });
    } catch (err) {
      if (err instanceof AppError && err.code === 'CONFLICT') {
        const latestServerTask = await getTaskForUser(userId, timeZone, taskId);
        await recordSyncOutcome({
          userId: ownerId,
          op,
          status: 'conflict',
          message: err.message,
          resultingVersion: latestServerTask.version,
        });
        results.push({
          operationId: op.operationId,
          clientUuid: op.clientUuid,
          type: op.type,
          status: 'conflict',
          idempotentReplay: false,
          message: err.message,
          task: latestServerTask,
        });
        continue;
      }
      throw err;
    }
  }

  return {
    results,
    serverNow: new Date().toISOString(),
  };
}

export async function pullTaskSyncDelta(
  userId: string,
  timeZone: string,
  sinceIso?: string,
): Promise<SyncPullData> {
  const ownerId = new Types.ObjectId(userId);
  const sinceDate = sinceIso ? new Date(sinceIso) : null;

  const list = await listTasksForUser(userId, timeZone, {
    sortBy: 'updatedAt',
    sortOrder: 'desc',
    page: 1,
    limit: 100,
  });

  const tombstoneFilter: Record<string, unknown> = {
    userId: ownerId,
    deletedAt: { $ne: null },
  };
  if (sinceDate && !Number.isNaN(sinceDate.getTime())) {
    tombstoneFilter['deletedAt'] = { $gt: sinceDate };
  }

  const deletedDocs = await TaskModel.find(tombstoneFilter).select('clientUuid').lean();

  return {
    tasks: list.items,
    deletedClientUuids: deletedDocs.map((d) => d.clientUuid),
    serverNow: new Date().toISOString(),
  };
}
