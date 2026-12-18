import { Types } from 'mongoose';
import type { ProductivityInsightsData } from '@sowen/contracts';
import { computeProductivityInsights, escapeCsvCell } from '@sowen/domain';
import { AppError } from '../errors/AppError.js';
import { PlannedBlockModel } from '../models/PlannedBlock.model.js';
import { TaskModel } from '../models/Task.model.js';
import { UserModel } from '../models/User.model.js';
import { WorkSessionModel } from '../models/WorkSession.model.js';
import {
  getAvailabilityPolicy,
  listAvailabilityExceptions,
} from './availability.service.js';
import { getUserWorldState } from './gamification.service.js';

export async function getProductivityInsightsForUser(
  userId: string,
  timeZone: string,
  days: number = 14,
  now: Date = new Date(),
): Promise<ProductivityInsightsData> {
  const ownerId = new Types.ObjectId(userId);
  const windowStart = new Date(now.getTime() - (days + 2) * 24 * 60 * 60_000);

  const [tasks, sessions] = await Promise.all([
    TaskModel.find({
      userId: ownerId,
      deletedAt: null,
    })
      .select('_id title category status dueAt completedAt originalEstimateMinutes')
      .lean(),
    WorkSessionModel.find({
      userId: ownerId,
      status: 'completed',
      endedAt: { $gte: windowStart, $lte: now },
    })
      .select('_id taskId mode status endedAt actualEffortSeconds')
      .lean(),
  ]);

  return computeProductivityInsights(
    tasks.map((t) => ({
      id: t._id.toString(),
      title: t.title,
      category: t.category,
      status: t.status,
      dueAt: t.dueAt,
      completedAt: t.completedAt,
      originalEstimateMinutes: t.originalEstimateMinutes,
    })),
    sessions.map((s) => ({
      id: s._id.toString(),
      taskId: s.taskId ? s.taskId.toString() : null,
      mode: s.mode,
      status: s.status,
      endedAt: s.endedAt,
      actualEffortSeconds: s.actualEffortSeconds,
    })),
    timeZone,
    now,
    days,
  );
}

export async function exportUserJsonArchive(userId: string) {
  const ownerId = new Types.ObjectId(userId);
  const user = await UserModel.findById(ownerId)
    .select('_id email displayName timezone createdAt updatedAt')
    .lean();

  if (!user) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'User not found' });
  }

  const [tasks, workSessions, plannedBlocks, availabilityPolicy, availabilityExceptions, world] =
    await Promise.all([
      TaskModel.find({ userId: ownerId, deletedAt: null }).sort({ createdAt: 1 }).lean(),
      WorkSessionModel.find({ userId: ownerId }).sort({ createdAt: 1 }).lean(),
      PlannedBlockModel.find({ userId: ownerId }).sort({ startAt: 1 }).lean(),
      getAvailabilityPolicy(userId),
      listAvailabilityExceptions(userId),
      getUserWorldState(userId),
    ]);

  return {
    exportVersion: '1.0',
    exportedAt: new Date().toISOString(),
    profile: {
      id: user._id.toString(),
      email: user.email,
      displayName: user.displayName,
      timezone: user.timezone,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    },
    tasks: tasks.map((t) => ({
      id: t._id.toString(),
      clientUuid: t.clientUuid,
      title: t.title,
      description: t.description,
      priority: t.priority,
      category: t.category,
      status: t.status,
      dueAt: t.dueAt ? t.dueAt.toISOString() : null,
      originalEstimateMinutes: t.originalEstimateMinutes,
      adjustedEstimateMinutes: t.adjustedEstimateMinutes,
      dependsOnTaskIds: (t.dependsOnTaskIds ?? []).map((id) => id.toString()),
      completedAt: t.completedAt ? t.completedAt.toISOString() : null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
    workSessions: workSessions.map((s) => ({
      id: s._id.toString(),
      clientUuid: s.clientUuid,
      taskId: s.taskId ? s.taskId.toString() : null,
      mode: s.mode,
      status: s.status,
      startedAt: s.startedAt.toISOString(),
      endedAt: s.endedAt ? s.endedAt.toISOString() : null,
      actualEffortSeconds: s.actualEffortSeconds,
      completionReason: s.completionReason,
      notes: s.notes,
    })),
    plannedBlocks: plannedBlocks.map((b) => ({
      id: b._id.toString(),
      clientUuid: b.clientUuid,
      taskId: b.taskId.toString(),
      startAt: b.startAt.toISOString(),
      endAt: b.endAt.toISOString(),
      source: b.source,
      notes: b.notes,
    })),
    availability: {
      policy: availabilityPolicy,
      exceptions: availabilityExceptions,
    },
    progression: {
      totalXp: world.totalXp,
      level: world.level,
      productiveDaysCount: world.productiveDaysCount,
      unlockedElements: world.elements.filter((e) => e.unlocked).map((e) => e.id),
      achievements: world.achievements.filter((a) => a.unlocked),
    },
  };
}

export async function exportUserCsvArchive(userId: string): Promise<string> {
  const ownerId = new Types.ObjectId(userId);
  const [tasks, sessions, blocks] = await Promise.all([
    TaskModel.find({ userId: ownerId, deletedAt: null }).sort({ createdAt: 1 }).lean(),
    WorkSessionModel.find({ userId: ownerId }).sort({ createdAt: 1 }).lean(),
    PlannedBlockModel.find({ userId: ownerId }).sort({ startAt: 1 }).lean(),
  ]);

  const header = [
    'recordType',
    'id',
    'titleOrMode',
    'category',
    'status',
    'priority',
    'dueAt',
    'originalEstimateMinutes',
    'actualEffortSeconds',
    'startedAt',
    'endedAt',
    'notesOrDescription',
  ]
    .map(escapeCsvCell)
    .join(',');

  const rows: string[] = [header];

  for (const t of tasks) {
    rows.push(
      [
        'task',
        t._id.toString(),
        t.title,
        t.category,
        t.status,
        t.priority,
        t.dueAt ? t.dueAt.toISOString() : '',
        t.originalEstimateMinutes ?? '',
        '',
        t.createdAt.toISOString(),
        t.completedAt ? t.completedAt.toISOString() : '',
        t.description,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  for (const s of sessions) {
    rows.push(
      [
        'work_session',
        s._id.toString(),
        s.mode,
        '',
        s.status,
        '',
        '',
        '',
        s.actualEffortSeconds,
        s.startedAt.toISOString(),
        s.endedAt ? s.endedAt.toISOString() : '',
        s.notes,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  for (const b of blocks) {
    rows.push(
      [
        'planned_block',
        b._id.toString(),
        b.source,
        '',
        'approved',
        '',
        '',
        '',
        '',
        b.startAt.toISOString(),
        b.endAt.toISOString(),
        b.notes,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return rows.join('\n');
}
