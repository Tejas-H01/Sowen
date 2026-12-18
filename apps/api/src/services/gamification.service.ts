import { Types } from 'mongoose';
import type { UserWorldStateData } from '@sowen/contracts';
import {
  ACHIEVEMENT_CATALOG,
  REWARD_POLICY,
  WORLD_ELEMENT_CATALOG,
  computeFocusSessionXp,
  computeProgressionSummary,
  getCalendarDateKey,
} from '@sowen/domain';
import { RewardEventModel, type RewardSourceType } from '../models/RewardEvent.model.js';
import { TaskModel } from '../models/Task.model.js';
import { UserAchievementModel } from '../models/UserAchievement.model.js';
import { UserWorldModel } from '../models/UserWorld.model.js';
import { WorkSessionModel } from '../models/WorkSession.model.js';

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: number }).code === 11000
  );
}

async function tryInsertRewardEvent(params: {
  userId: Types.ObjectId;
  idempotencyKey: string;
  sourceType: RewardSourceType;
  sourceId: string;
  xpAmount: number;
  description: string;
}): Promise<boolean> {
  if (params.xpAmount <= 0) {
    return false;
  }
  try {
    await RewardEventModel.create({
      userId: params.userId,
      idempotencyKey: params.idempotencyKey,
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      xpAmount: params.xpAmount,
      description: params.description,
    });
    return true;
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return false;
    }
    throw err;
  }
}

async function tryUnlockAchievement(
  userId: Types.ObjectId,
  achievementId: string,
  now: Date,
): Promise<void> {
  const def = ACHIEVEMENT_CATALOG.find((a) => a.id === achievementId);
  if (!def) return;

  try {
    await UserAchievementModel.create({
      userId,
      achievementId,
      unlockedAt: now,
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return;
    }
    throw err;
  }

  await tryInsertRewardEvent({
    userId,
    idempotencyKey: `achievement:${achievementId}`,
    sourceType: 'achievement',
    sourceId: achievementId,
    xpAmount: def.xpBonus,
    description: `Achievement unlocked: ${def.title}`,
  });
}

/**
 * Recomputes user world projection from the authoritative reward_events ledger.
 */
async function reconcileUserWorld(
  userId: Types.ObjectId,
  productiveDateKey?: string,
): Promise<void> {
  const [sumRow] = await RewardEventModel.aggregate<{ totalXp: number }>([
    { $match: { userId } },
    { $group: { _id: null, totalXp: { $sum: '$xpAmount' } } },
  ]);
  const totalXp = sumRow?.totalXp ?? 0;
  const summary = computeProgressionSummary(totalXp);

  const update: Record<string, unknown> = {
    $set: {
      totalXp: summary.totalXp,
      level: summary.level,
      unlockedElementIds: summary.unlockedElementIds,
    },
  };
  if (productiveDateKey) {
    update['$addToSet'] = { productiveDateKeys: productiveDateKey };
  }

  await UserWorldModel.findOneAndUpdate({ userId }, update, {
    upsert: true,
    returnDocument: 'after',
  });
}

async function evaluateUserAchievements(
  userId: Types.ObjectId,
  now: Date,
): Promise<void> {
  const [completedTasksCount, timedSessions, world] = await Promise.all([
    TaskModel.countDocuments({ userId, deletedAt: null, status: 'completed' }),
    WorkSessionModel.find({
      userId,
      status: 'completed',
      mode: { $in: ['pomodoro', 'deep_work', 'stopwatch'] },
      actualEffortSeconds: { $gte: REWARD_POLICY.MIN_QUALIFYING_FOCUS_SECONDS },
    })
      .select('mode actualEffortSeconds')
      .lean(),
    UserWorldModel.findOne({ userId }).select('productiveDateKeys').lean(),
  ]);

  if (completedTasksCount >= 1) {
    await tryUnlockAchievement(userId, 'first_task_completed', now);
  }
  if (completedTasksCount >= 5) {
    await tryUnlockAchievement(userId, 'five_tasks_completed', now);
  }

  if (timedSessions.length >= 1) {
    await tryUnlockAchievement(userId, 'first_focus_session', now);
  }

  const hasDeepWork45 = timedSessions.some(
    (s) => s.mode === 'deep_work' && s.actualEffortSeconds >= REWARD_POLICY.DEEP_WORK_MILESTONE_SECONDS,
  );
  if (hasDeepWork45) {
    await tryUnlockAchievement(userId, 'deep_work_45', now);
  }

  const totalTimedSeconds = timedSessions.reduce((sum, s) => sum + s.actualEffortSeconds, 0);
  if (totalTimedSeconds >= 2 * 60 * 60) {
    await tryUnlockAchievement(userId, 'cumulative_focus_2h', now);
  }

  const productiveDays = world?.productiveDateKeys?.length ?? 0;
  if (productiveDays >= 3) {
    await tryUnlockAchievement(userId, 'productive_days_3', now);
  }
}

export async function recordTaskCompletionReward(
  userId: string,
  taskId: string,
  taskTitle: string,
  hadPrerequisites: boolean,
  timeZone: string,
  now: Date = new Date(),
): Promise<void> {
  const ownerId = new Types.ObjectId(userId);
  const dateKey = getCalendarDateKey(now, timeZone);

  await tryInsertRewardEvent({
    userId: ownerId,
    idempotencyKey: `task_completed:${taskId}`,
    sourceType: 'task_completed',
    sourceId: taskId,
    xpAmount: REWARD_POLICY.TASK_COMPLETED_XP,
    description: `Completed task: ${taskTitle}`,
  });

  if (hadPrerequisites) {
    await tryUnlockAchievement(ownerId, 'dependency_chain_cleared', now);
  }

  await reconcileUserWorld(ownerId, dateKey);
  await evaluateUserAchievements(ownerId, now);
  await reconcileUserWorld(ownerId);
}

export async function recordFocusCompletionReward(
  userId: string,
  sessionId: string,
  mode: 'pomodoro' | 'deep_work' | 'stopwatch' | 'manual',
  actualEffortSeconds: number,
  timeZone: string,
  now: Date = new Date(),
): Promise<void> {
  if (mode === 'manual') {
    return;
  }

  const ownerId = new Types.ObjectId(userId);
  const dateKey = getCalendarDateKey(now, timeZone);
  const { baseXp, deepWorkMilestoneXp } = computeFocusSessionXp(mode, actualEffortSeconds);

  await tryInsertRewardEvent({
    userId: ownerId,
    idempotencyKey: `focus_completed:${sessionId}`,
    sourceType: 'focus_completed',
    sourceId: sessionId,
    xpAmount: baseXp,
    description: `Completed ${mode.replace('_', ' ')} session (${Math.round(actualEffortSeconds / 60)}m)`,
  });

  if (deepWorkMilestoneXp > 0) {
    await tryInsertRewardEvent({
      userId: ownerId,
      idempotencyKey: `deep_work_milestone:${sessionId}`,
      sourceType: 'deep_work_milestone',
      sourceId: sessionId,
      xpAmount: deepWorkMilestoneXp,
      description: 'Sustained 45m+ Deep Work milestone',
    });
  }

  await reconcileUserWorld(ownerId, dateKey);
  await evaluateUserAchievements(ownerId, now);
  await reconcileUserWorld(ownerId);
}

export async function getUserWorldState(userId: string): Promise<UserWorldStateData> {
  const ownerId = new Types.ObjectId(userId);

  const [world, unlockedAchievements, recentRewards] = await Promise.all([
    UserWorldModel.findOne({ userId: ownerId }).lean(),
    UserAchievementModel.find({ userId: ownerId }).lean(),
    RewardEventModel.find({ userId: ownerId }).sort({ createdAt: -1 }).limit(15).lean(),
  ]);

  const totalXp = world?.totalXp ?? 0;
  const summary = computeProgressionSummary(totalXp);
  const unlockedSet = new Set(summary.unlockedElementIds);
  const achievementMap = new Map(
    unlockedAchievements.map((a) => [a.achievementId, a.unlockedAt]),
  );

  return {
    totalXp: summary.totalXp,
    level: summary.level,
    currentLevelMinXp: summary.currentLevelMinXp,
    nextLevelXp: summary.nextLevelXp,
    progressRatio: summary.progressRatio,
    productiveDaysCount: world?.productiveDateKeys?.length ?? 0,
    elements: WORLD_ELEMENT_CATALOG.map((el) => ({
      id: el.id,
      name: el.name,
      category: el.category,
      requiredXp: el.requiredXp,
      requiredLevel: el.requiredLevel,
      description: el.description,
      unlocked: unlockedSet.has(el.id),
    })),
    achievements: ACHIEVEMENT_CATALOG.map((def) => {
      const unlockedAt = achievementMap.get(def.id) ?? null;
      return {
        id: def.id,
        title: def.title,
        description: def.description,
        requirementText: def.requirementText,
        xpBonus: def.xpBonus,
        unlocked: unlockedAt !== null,
        unlockedAt: unlockedAt ? unlockedAt.toISOString() : null,
      };
    }),
    recentRewards: recentRewards.map((r) => ({
      id: r._id.toString(),
      sourceType: r.sourceType,
      xpAmount: r.xpAmount,
      description: r.description,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}
