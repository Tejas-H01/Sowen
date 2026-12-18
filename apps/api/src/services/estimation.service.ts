import { Types } from 'mongoose';
import type { UserEstimationProfileDto } from '@sowen/contracts';
import {
  buildUserEstimationBaseline,
  classifySampleConfidence,
  evaluateTaskEstimation,
  type UserEstimationBaseline,
} from '@sowen/domain';
import { AppError } from '../errors/AppError.js';
import { TaskModel } from '../models/Task.model.js';
import { WorkSessionModel } from '../models/WorkSession.model.js';

/**
 * Aggregates all completed estimated tasks and their authoritative work-session effort
 * in two batch queries (zero per-task queries).
 */
export async function loadUserEstimationBaseline(
  userId: string,
): Promise<UserEstimationBaseline> {
  const ownerId = new Types.ObjectId(userId);

  const completedTasks = await TaskModel.find({
    userId: ownerId,
    deletedAt: null,
    status: 'completed',
    originalEstimateMinutes: { $gt: 0 },
    completedAt: { $ne: null },
  })
    .select('_id category status originalEstimateMinutes completedAt')
    .lean();

  if (completedTasks.length === 0) {
    return buildUserEstimationBaseline([]);
  }

  const taskIds = completedTasks.map((t) => t._id);
  const effortRows = await WorkSessionModel.aggregate<{
    _id: Types.ObjectId;
    totalSeconds: number;
  }>([
    {
      $match: {
        userId: ownerId,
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

  const effortMap = new Map<string, number>();
  for (const row of effortRows) {
    effortMap.set(row._id.toString(), row.totalSeconds);
  }

  return buildUserEstimationBaseline(
    completedTasks.map((t) => ({
      category: t.category,
      status: t.status,
      originalEstimateMinutes: t.originalEstimateMinutes,
      actualEffortSeconds: effortMap.get(t._id.toString()) ?? 0,
      completedAt: t.completedAt,
    })),
  );
}

export async function getUserEstimationProfile(
  userId: string,
): Promise<UserEstimationProfileDto> {
  const baseline = await loadUserEstimationBaseline(userId);
  return {
    overallSampleCount: baseline.overallSampleCount,
    overallFactor: baseline.overall ? baseline.overall.boundedFactor : null,
    overallConfidence: classifySampleConfidence(baseline.overallSampleCount),
    categories: Object.entries(baseline.byCategory).map(([category, data]) => ({
      category,
      sampleCount: data.sampleCount,
      medianRatio: data.medianRatio,
      boundedFactor: data.boundedFactor,
      confidence: data.confidence,
    })),
  };
}

export async function computeSuggestedMinutesForTask(
  userId: string,
  taskId: string,
): Promise<{ suggestedMinutes: number }> {
  const task = await TaskModel.findOne({
    _id: new Types.ObjectId(taskId),
    userId: new Types.ObjectId(userId),
    deletedAt: null,
  })
    .select('category status originalEstimateMinutes adjustedEstimateMinutes remainingEffortOverrideMinutes estimationFeedbackStatus')
    .lean();

  if (!task) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Task not found',
    });
  }

  if (task.originalEstimateMinutes === null || task.originalEstimateMinutes <= 0) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Cannot calibrate an unestimated task without an original estimate',
    });
  }

  const baseline = await loadUserEstimationBaseline(userId);
  const result = evaluateTaskEstimation(
    {
      category: task.category,
      status: task.status,
      originalEstimateMinutes: task.originalEstimateMinutes,
      acceptedEstimateMinutes: task.adjustedEstimateMinutes,
      remainingEffortOverrideMinutes: task.remainingEffortOverrideMinutes,
      feedbackStatus: task.estimationFeedbackStatus,
      actualEffortSeconds: 0,
    },
    baseline,
  );

  return {
    suggestedMinutes: result.suggestedAdjustedMinutes ?? task.originalEstimateMinutes,
  };
}
