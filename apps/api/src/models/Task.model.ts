import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  ESTIMATION_FEEDBACK_STATUSES,
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type EstimationFeedbackStatus,
  type TaskCategory,
  type TaskPriority,
  type TaskStatus,
} from '@sowen/contracts';

export interface TaskDocument extends Document {
  clientUuid: string;
  userId: Types.ObjectId;
  title: string;
  description: string;
  priority: TaskPriority;
  category: TaskCategory;
  status: TaskStatus;
  dueAt: Date | null;
  originalEstimateMinutes: number | null;
  adjustedEstimateMinutes: number | null;
  remainingEffortOverrideMinutes: number | null;
  estimationFeedbackStatus: EstimationFeedbackStatus;
  dependsOnTaskIds: Types.ObjectId[];
  completedAt: Date | null;
  version: number;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const taskSchema = new Schema<TaskDocument>(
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
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      required: true,
      default: 'medium',
    },
    category: {
      type: String,
      enum: TASK_CATEGORIES,
      required: true,
      default: 'Personal',
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      required: true,
      default: 'pending',
    },
    dueAt: {
      type: Date,
      default: null,
    },
    originalEstimateMinutes: {
      type: Number,
      default: null,
    },
    adjustedEstimateMinutes: {
      type: Number,
      default: null,
    },
    remainingEffortOverrideMinutes: {
      type: Number,
      default: null,
    },
    estimationFeedbackStatus: {
      type: String,
      enum: ESTIMATION_FEEDBACK_STATUSES,
      required: true,
      default: 'none',
    },
    dependsOnTaskIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Task',
      },
    ],
    completedAt: {
      type: Date,
      default: null,
    },
    version: {
      type: Number,
      required: true,
      default: 1,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'tasks',
    timestamps: true,
  },
);

taskSchema.index({ userId: 1, clientUuid: 1 }, { unique: true });
taskSchema.index({ userId: 1, deletedAt: 1, status: 1, dueAt: 1 });
taskSchema.index({ userId: 1, deletedAt: 1, category: 1, priority: 1 });
taskSchema.index({ userId: 1, deletedAt: 1, updatedAt: -1 });
taskSchema.index({ userId: 1, deletedAt: 1, dependsOnTaskIds: 1 });

export const TaskModel: Model<TaskDocument> =
  (mongoose.models['Task'] as Model<TaskDocument> | undefined) ??
  mongoose.model<TaskDocument>('Task', taskSchema);
