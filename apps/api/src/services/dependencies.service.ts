import mongoose, { Types, type ClientSession } from 'mongoose';
import type { DependencyGraphData, TaskDependenciesDetailDto } from '@sowen/contracts';
import {
  analyzeTaskDependencies,
  computeTopologicalOrder,
  validateAddPrerequisite,
  type DependencyGraphTaskNode,
} from '@sowen/domain';
import { AppError } from '../errors/AppError.js';
import { TaskModel } from '../models/Task.model.js';
import { UserModel } from '../models/User.model.js';

export async function loadUserDependencyNodes(
  userId: string,
  session?: ClientSession,
): Promise<DependencyGraphTaskNode[]> {
  const query = TaskModel.find({
    userId: new Types.ObjectId(userId),
  })
    .select('_id title status deletedAt dependsOnTaskIds')
    .lean();

  if (session) {
    query.session(session);
  }

  const docs = await query;
  return docs.map((doc) => ({
    id: doc._id.toString(),
    title: doc.title,
    status: doc.status,
    deletedAt: doc.deletedAt,
    dependsOnTaskIds: (doc.dependsOnTaskIds ?? []).map((id) => id.toString()),
  }));
}

export async function getTaskDependenciesDetail(
  userId: string,
  taskId: string,
): Promise<TaskDependenciesDetailDto> {
  if (!Types.ObjectId.isValid(taskId)) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
  }

  const nodes = await loadUserDependencyNodes(userId);
  const target = nodes.find((n) => n.id === taskId && n.deletedAt === null);
  if (!target) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
  }

  const analysis = analyzeTaskDependencies(nodes, taskId);
  return {
    taskId,
    isBlocked: analysis.isBlocked,
    isActionable: analysis.isActionable,
    blockingReasons: analysis.blockingReasons,
    directPrerequisites: analysis.directPrerequisites,
    transitivePrerequisiteIds: analysis.transitivePrerequisiteIds,
    directDependents: analysis.directDependents,
    downstreamImpactIds: analysis.downstreamImpactIds,
  };
}

export async function getUserDependencyGraph(userId: string): Promise<DependencyGraphData> {
  const nodes = await loadUserDependencyNodes(userId);
  const activeNodes = nodes.filter((n) => n.deletedAt === null);
  const { orderedIds, hasCycle } = computeTopologicalOrder(nodes);

  const edges: Array<{ fromTaskId: string; toTaskId: string }> = [];
  const blockedTaskIds: string[] = [];
  const actionableTaskIds: string[] = [];

  for (const node of activeNodes) {
    for (const prereqId of node.dependsOnTaskIds) {
      edges.push({ fromTaskId: prereqId, toTaskId: node.id });
    }
    const analysis = analyzeTaskDependencies(nodes, node.id);
    if (analysis.isBlocked) blockedTaskIds.push(node.id);
    if (analysis.isActionable) actionableTaskIds.push(node.id);
  }

  return {
    orderedTaskIds: orderedIds,
    hasCycle,
    edges,
    blockedTaskIds,
    actionableTaskIds,
  };
}

async function withGraphTransaction<T>(
  userId: string,
  operation: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const ownerId = new Types.ObjectId(userId);
  const session = await mongoose.startSession();

  try {
    let result!: T;
    await session.withTransaction(async () => {
      const user = await UserModel.findById(ownerId)
        .select('graphRevision')
        .session(session)
        .lean();
      if (!user) {
        throw new AppError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'User account not found',
        });
      }

      const currentRev = user.graphRevision ?? 1;
      const bumped = await UserModel.findOneAndUpdate(
        { _id: ownerId, graphRevision: currentRev },
        { $inc: { graphRevision: 1 } },
        { session, returnDocument: 'after' },
      ).lean();

      if (!bumped) {
        throw new AppError({
          statusCode: 409,
          code: 'CONFLICT',
          message: 'Concurrent dependency graph modification; please retry',
        });
      }

      result = await operation(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export async function addTaskPrerequisite(
  userId: string,
  taskId: string,
  prerequisiteTaskId: string,
): Promise<TaskDependenciesDetailDto> {
  if (!Types.ObjectId.isValid(taskId) || !Types.ObjectId.isValid(prerequisiteTaskId)) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
  }

  await withGraphTransaction(userId, async (session) => {
    const nodes = await loadUserDependencyNodes(userId, session);
    const validation = validateAddPrerequisite(nodes, taskId, prerequisiteTaskId);

    if (!validation.valid) {
      const reason = validation.reason ?? 'Invalid dependency';
      if (reason.includes('not found')) {
        throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
      }
      if (reason.includes('already exists')) {
        throw new AppError({ statusCode: 409, code: 'CONFLICT', message: reason });
      }
      throw new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message: reason });
    }

    await TaskModel.updateOne(
      {
        _id: new Types.ObjectId(taskId),
        userId: new Types.ObjectId(userId),
        deletedAt: null,
      },
      {
        $addToSet: { dependsOnTaskIds: new Types.ObjectId(prerequisiteTaskId) },
        $inc: { version: 1 },
      },
      { session },
    );
  });

  return getTaskDependenciesDetail(userId, taskId);
}

export async function removeTaskPrerequisite(
  userId: string,
  taskId: string,
  prerequisiteTaskId: string,
): Promise<TaskDependenciesDetailDto> {
  if (!Types.ObjectId.isValid(taskId) || !Types.ObjectId.isValid(prerequisiteTaskId)) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
  }

  await withGraphTransaction(userId, async (session) => {
    const updated = await TaskModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(taskId),
        userId: new Types.ObjectId(userId),
        deletedAt: null,
      },
      {
        $pull: { dependsOnTaskIds: new Types.ObjectId(prerequisiteTaskId) },
        $inc: { version: 1 },
      },
      { session, returnDocument: 'after' },
    ).lean();

    if (!updated) {
      throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Task not found' });
    }
  });

  return getTaskDependenciesDetail(userId, taskId);
}
