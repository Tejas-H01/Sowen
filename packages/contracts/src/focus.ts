import { z } from 'zod';
import { UuidSchema } from './common.js';

export const WORK_SESSION_MODES = ['pomodoro', 'deep_work', 'stopwatch', 'manual'] as const;
export type WorkSessionMode = (typeof WORK_SESSION_MODES)[number];
export const WorkSessionModeSchema = z.enum(WORK_SESSION_MODES);

export const WORK_SESSION_STATUSES = ['active', 'paused', 'completed', 'cancelled'] as const;
export type WorkSessionStatus = (typeof WORK_SESSION_STATUSES)[number];
export const WorkSessionStatusSchema = z.enum(WORK_SESSION_STATUSES);

export const POMODORO_PHASES = ['work', 'short_break', 'long_break'] as const;
export type PomodoroPhase = (typeof POMODORO_PHASES)[number];
export const PomodoroPhaseSchema = z.enum(POMODORO_PHASES);

export const COMPLETION_REASONS = [
  'completed',
  'finished_early',
  'manual_entry',
  'cancelled',
] as const;
export type CompletionReason = (typeof COMPLETION_REASONS)[number];
export const CompletionReasonSchema = z.enum(COMPLETION_REASONS);

export const PomodoroConfigSchema = z
  .object({
    workDurationMinutes: z.number().int().min(1).max(180).default(25),
    shortBreakMinutes: z.number().int().min(1).max(60).default(5),
    longBreakMinutes: z.number().int().min(1).max(90).default(15),
    intervalsBeforeLongBreak: z.number().int().min(1).max(10).default(4),
  })
  .strict();

export type PomodoroConfig = z.infer<typeof PomodoroConfigSchema>;

export const StartFocusSessionRequestSchema = z
  .object({
    clientUuid: UuidSchema.optional(),
    taskId: z.string().trim().min(1).nullable().optional(),
    mode: z.enum(['pomodoro', 'deep_work', 'stopwatch']),
    plannedDurationMinutes: z.number().int().min(1).max(480).optional(),
    pomodoroConfig: PomodoroConfigSchema.optional(),
    notes: z.string().trim().max(2000).default(''),
  })
  .strict();

export type StartFocusSessionRequest = z.infer<typeof StartFocusSessionRequestSchema>;

export const SessionVersionActionSchema = z
  .object({
    version: z.number().int().min(1),
  })
  .strict();

export type SessionVersionAction = z.infer<typeof SessionVersionActionSchema>;

export const FinishFocusSessionRequestSchema = z
  .object({
    version: z.number().int().min(1),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

export type FinishFocusSessionRequest = z.infer<typeof FinishFocusSessionRequestSchema>;

export const LogManualEffortRequestSchema = z
  .object({
    clientUuid: UuidSchema.optional(),
    taskId: z.string().trim().min(1).nullable().optional(),
    durationMinutes: z
      .number()
      .int('Duration must be a whole number of minutes')
      .min(1, 'Duration must be at least 1 minute')
      .max(1440, 'Duration cannot exceed 24 hours (1440 minutes)'),
    workedAt: z.iso.datetime({ offset: true }),
    notes: z.string().trim().max(2000).default(''),
  })
  .strict();

export type LogManualEffortRequest = z.infer<typeof LogManualEffortRequestSchema>;

export const FocusSessionListQuerySchema = z
  .object({
    taskId: z.string().trim().min(1).optional(),
    mode: WorkSessionModeSchema.optional(),
    status: WorkSessionStatusSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type FocusSessionListQuery = z.infer<typeof FocusSessionListQuerySchema>;

export const WorkSessionDtoSchema = z.object({
  id: z.string(),
  clientUuid: UuidSchema,
  taskId: z.string().nullable(),
  taskTitle: z.string().nullable(),
  mode: WorkSessionModeSchema,
  status: WorkSessionStatusSchema,
  pomodoroPhase: PomodoroPhaseSchema.nullable(),
  completedWorkIntervals: z.number().int().min(0),
  pomodoroConfig: PomodoroConfigSchema.nullable(),
  plannedDurationSeconds: z.number().int().nullable(),
  startedAt: z.iso.datetime(),
  currentIntervalStartedAt: z.iso.datetime(),
  pausedAt: z.iso.datetime().nullable(),
  accumulatedPausedMs: z.number().int().min(0),
  accumulatedActiveSeconds: z.number().int().min(0),
  endedAt: z.iso.datetime().nullable(),
  actualEffortSeconds: z.number().int().min(0),
  actualEffortMinutes: z.number().int().min(0),
  completionReason: CompletionReasonSchema.nullable(),
  notes: z.string(),
  version: z.number().int().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type WorkSessionDto = z.infer<typeof WorkSessionDtoSchema>;

export const ActiveFocusSessionDataSchema = z.object({
  session: WorkSessionDtoSchema.nullable(),
  serverNow: z.iso.datetime(),
});

export type ActiveFocusSessionData = z.infer<typeof ActiveFocusSessionDataSchema>;

export const DailyFocusStatsDataSchema = z.object({
  timezone: z.string(),
  todayDateKey: z.string(),
  totalFocusSeconds: z.number().int().min(0),
  totalFocusMinutes: z.number().int().min(0),
  completedSessionCount: z.number().int().min(0),
});

export type DailyFocusStatsData = z.infer<typeof DailyFocusStatsDataSchema>;

export const TaskEffortSummaryDataSchema = z.object({
  taskId: z.string(),
  taskTitle: z.string(),
  originalEstimateMinutes: z.number().int().nullable(),
  actualEffortSeconds: z.number().int().min(0),
  actualEffortMinutes: z.number().int().min(0),
  completedSessionCount: z.number().int().min(0),
  recentSessions: z.array(WorkSessionDtoSchema),
});

export type TaskEffortSummaryData = z.infer<typeof TaskEffortSummaryDataSchema>;
