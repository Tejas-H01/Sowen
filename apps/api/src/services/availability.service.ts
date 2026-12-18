import { Types } from 'mongoose';
import type {
  AvailabilityExceptionDto,
  AvailabilityPolicyDto,
  CreateAvailabilityExceptionRequest,
  UpdateAvailabilityPolicyRequest,
  WorkloadFeasibilityReportDto,
} from '@sowen/contracts';
import {
  evaluateWorkloadFeasibility,
  expandAvailableSlots,
  validateNonOverlappingWindows,
  type OccupiedTimeInterval,
} from '@sowen/domain';
import { AppError } from '../errors/AppError.js';
import { AvailabilityExceptionModel } from '../models/AvailabilityException.model.js';
import { AvailabilityRuleModel } from '../models/AvailabilityRule.model.js';
import { listTasksForUser } from './task.service.js';

export const DEFAULT_WEEKLY_SCHEDULE: AvailabilityPolicyDto['weeklySchedule'] = [
  { weekday: 0, windows: [] },
  {
    weekday: 1,
    windows: [
      { startTime: '09:00', endTime: '12:00' },
      { startTime: '14:00', endTime: '17:00' },
    ],
  },
  {
    weekday: 2,
    windows: [
      { startTime: '09:00', endTime: '12:00' },
      { startTime: '14:00', endTime: '17:00' },
    ],
  },
  {
    weekday: 3,
    windows: [
      { startTime: '09:00', endTime: '12:00' },
      { startTime: '14:00', endTime: '17:00' },
    ],
  },
  {
    weekday: 4,
    windows: [
      { startTime: '09:00', endTime: '12:00' },
      { startTime: '14:00', endTime: '17:00' },
    ],
  },
  {
    weekday: 5,
    windows: [
      { startTime: '09:00', endTime: '12:00' },
      { startTime: '14:00', endTime: '17:00' },
    ],
  },
  { weekday: 6, windows: [] },
];

export async function getAvailabilityPolicy(userId: string): Promise<AvailabilityPolicyDto> {
  const existing = await AvailabilityRuleModel.findOne({
    userId: new Types.ObjectId(userId),
  }).lean();

  if (!existing) {
    return {
      weeklySchedule: DEFAULT_WEEKLY_SCHEDULE,
      bufferMinutesPerHour: 10,
      defaultBreakMinutes: 5,
    };
  }

  return {
    weeklySchedule: existing.weeklySchedule.map((r) => ({
      weekday: r.weekday,
      windows: r.windows.map((w) => ({ startTime: w.startTime, endTime: w.endTime })),
    })),
    bufferMinutesPerHour: existing.bufferMinutesPerHour,
    defaultBreakMinutes: existing.defaultBreakMinutes,
  };
}

export async function upsertAvailabilityPolicy(
  userId: string,
  input: UpdateAvailabilityPolicyRequest,
): Promise<AvailabilityPolicyDto> {
  const seenWeekdays = new Set<number>();
  for (const rule of input.weeklySchedule) {
    if (seenWeekdays.has(rule.weekday)) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: `Duplicate rule for weekday ${rule.weekday}`,
      });
    }
    seenWeekdays.add(rule.weekday);
    const check = validateNonOverlappingWindows(rule.windows);
    if (!check.valid) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: check.reason ?? 'Invalid availability window',
      });
    }
  }

  const normalizedSchedule = Array.from({ length: 7 }, (_, weekday) => {
    const match = input.weeklySchedule.find((r) => r.weekday === weekday);
    const sorted = [...(match?.windows ?? [])].sort((a, b) =>
      a.startTime.localeCompare(b.startTime),
    );
    return { weekday, windows: sorted };
  });

  const saved = await AvailabilityRuleModel.findOneAndUpdate(
    { userId: new Types.ObjectId(userId) },
    {
      $set: {
        weeklySchedule: normalizedSchedule,
        bufferMinutesPerHour: input.bufferMinutesPerHour,
        defaultBreakMinutes: input.defaultBreakMinutes,
      },
    },
    { upsert: true, returnDocument: 'after' },
  ).lean();

  return {
    weeklySchedule: saved.weeklySchedule.map((r) => ({
      weekday: r.weekday,
      windows: r.windows.map((w) => ({ startTime: w.startTime, endTime: w.endTime })),
    })),
    bufferMinutesPerHour: saved.bufferMinutesPerHour,
    defaultBreakMinutes: saved.defaultBreakMinutes,
  };
}

export async function listAvailabilityExceptions(
  userId: string,
): Promise<AvailabilityExceptionDto[]> {
  const docs = await AvailabilityExceptionModel.find({
    userId: new Types.ObjectId(userId),
  })
    .sort({ dateKey: 1 })
    .lean();

  return docs.map((d) => ({
    id: d._id.toString(),
    dateKey: d.dateKey,
    isUnavailable: d.isUnavailable,
    windows: d.windows.map((w) => ({ startTime: w.startTime, endTime: w.endTime })),
    reason: d.reason,
  }));
}

export async function upsertAvailabilityException(
  userId: string,
  input: CreateAvailabilityExceptionRequest,
): Promise<AvailabilityExceptionDto> {
  if (!input.isUnavailable) {
    const check = validateNonOverlappingWindows(input.windows);
    if (!check.valid) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: check.reason ?? 'Invalid exception windows',
      });
    }
  }

  const windows = input.isUnavailable
    ? []
    : [...input.windows].sort((a, b) => a.startTime.localeCompare(b.startTime));

  const saved = await AvailabilityExceptionModel.findOneAndUpdate(
    {
      userId: new Types.ObjectId(userId),
      dateKey: input.dateKey,
    },
    {
      $set: {
        isUnavailable: input.isUnavailable,
        windows,
        reason: input.reason,
      },
    },
    { upsert: true, returnDocument: 'after' },
  ).lean();

  return {
    id: saved._id.toString(),
    dateKey: saved.dateKey,
    isUnavailable: saved.isUnavailable,
    windows: saved.windows.map((w) => ({ startTime: w.startTime, endTime: w.endTime })),
    reason: saved.reason,
  };
}

export async function deleteAvailabilityException(
  userId: string,
  exceptionId: string,
): Promise<{ deletedId: string }> {
  if (!Types.ObjectId.isValid(exceptionId)) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Exception not found' });
  }

  const deleted = await AvailabilityExceptionModel.findOneAndDelete({
    _id: new Types.ObjectId(exceptionId),
    userId: new Types.ObjectId(userId),
  }).lean();

  if (!deleted) {
    throw new AppError({ statusCode: 404, code: 'NOT_FOUND', message: 'Exception not found' });
  }

  return { deletedId: deleted._id.toString() };
}

export async function computeUserFeasibilityReport(
  userId: string,
  timeZone: string,
  horizonDays: number = 14,
  now: Date = new Date(),
  occupiedIntervals: readonly OccupiedTimeInterval[] = [],
): Promise<WorkloadFeasibilityReportDto> {
  const [policy, exceptions, taskList] = await Promise.all([
    getAvailabilityPolicy(userId),
    listAvailabilityExceptions(userId),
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
    occupiedIntervals,
    timeZone,
    now,
    horizonDays,
  );

  const approvedPlannedMinutes = occupiedIntervals.reduce(
    (sum, occ) =>
      sum + Math.max(0, Math.floor((occ.endAt.getTime() - occ.startAt.getTime()) / 60_000)),
    0,
  );

  return evaluateWorkloadFeasibility(
    taskList.items.map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      status: t.status,
      dueAt: t.dueAt ? new Date(t.dueAt) : null,
      remainingEffortMinutes: t.estimation.remainingEffortMinutes,
      isBlocked: t.dependencies.isBlocked,
      blockingReasons: t.dependencies.blockingReasons,
      dependsOnTaskIds: t.dependencies.dependsOnTaskIds,
    })),
    slots,
    approvedPlannedMinutes,
    now,
    horizonDays,
  );
}
