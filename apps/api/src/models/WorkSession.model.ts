import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  COMPLETION_REASONS,
  POMODORO_PHASES,
  WORK_SESSION_MODES,
  WORK_SESSION_STATUSES,
  type CompletionReason,
  type PomodoroConfig,
  type PomodoroPhase,
  type WorkSessionMode,
  type WorkSessionStatus,
} from '@sowen/contracts';

export interface WorkSessionDocument extends Document {
  clientUuid: string;
  userId: Types.ObjectId;
  taskId: Types.ObjectId | null;
  mode: WorkSessionMode;
  status: WorkSessionStatus;
  pomodoroPhase: PomodoroPhase | null;
  completedWorkIntervals: number;
  pomodoroConfig: PomodoroConfig | null;
  plannedDurationSeconds: number | null;
  startedAt: Date;
  currentIntervalStartedAt: Date;
  pausedAt: Date | null;
  accumulatedPausedMs: number;
  accumulatedActiveSeconds: number;
  endedAt: Date | null;
  actualEffortSeconds: number;
  completionReason: CompletionReason | null;
  notes: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const pomodoroConfigSchema = new Schema<PomodoroConfig>(
  {
    workDurationMinutes: { type: Number, required: true },
    shortBreakMinutes: { type: Number, required: true },
    longBreakMinutes: { type: Number, required: true },
    intervalsBeforeLongBreak: { type: Number, required: true },
  },
  { _id: false },
);

const workSessionSchema = new Schema<WorkSessionDocument>(
  {
    clientUuid: {
      type: String,
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    taskId: {
      type: Schema.Types.ObjectId,
      ref: 'Task',
      default: null,
    },
    mode: {
      type: String,
      enum: WORK_SESSION_MODES,
      required: true,
    },
    status: {
      type: String,
      enum: WORK_SESSION_STATUSES,
      required: true,
    },
    pomodoroPhase: {
      type: String,
      enum: POMODORO_PHASES,
      default: null,
    },
    completedWorkIntervals: {
      type: Number,
      required: true,
      default: 0,
    },
    pomodoroConfig: {
      type: pomodoroConfigSchema,
      default: null,
    },
    plannedDurationSeconds: {
      type: Number,
      default: null,
    },
    startedAt: {
      type: Date,
      required: true,
    },
    currentIntervalStartedAt: {
      type: Date,
      required: true,
    },
    pausedAt: {
      type: Date,
      default: null,
    },
    accumulatedPausedMs: {
      type: Number,
      required: true,
      default: 0,
    },
    accumulatedActiveSeconds: {
      type: Number,
      required: true,
      default: 0,
    },
    endedAt: {
      type: Date,
      default: null,
    },
    actualEffortSeconds: {
      type: Number,
      required: true,
      default: 0,
    },
    completionReason: {
      type: String,
      enum: COMPLETION_REASONS,
      default: null,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
    version: {
      type: Number,
      required: true,
      default: 1,
    },
  },
  {
    collection: 'work_sessions',
    timestamps: true,
  },
);

workSessionSchema.index({ userId: 1, clientUuid: 1 }, { unique: true });
workSessionSchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['active', 'paused'] },
    },
  },
);
workSessionSchema.index({ userId: 1, status: 1, endedAt: -1 });
workSessionSchema.index({ userId: 1, taskId: 1, status: 1, endedAt: -1 });

export const WorkSessionModel: Model<WorkSessionDocument> =
  (mongoose.models['WorkSession'] as Model<WorkSessionDocument> | undefined) ??
  mongoose.model<WorkSessionDocument>('WorkSession', workSessionSchema);
