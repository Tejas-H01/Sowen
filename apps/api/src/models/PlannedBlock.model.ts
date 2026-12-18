import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface PlannedBlockDocument extends Document {
  clientUuid: string;
  userId: Types.ObjectId;
  taskId: Types.ObjectId;
  startAt: Date;
  endAt: Date;
  source: 'suggested' | 'manual';
  notes: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const plannedBlockSchema = new Schema<PlannedBlockDocument>(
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
      required: true,
    },
    startAt: {
      type: Date,
      required: true,
    },
    endAt: {
      type: Date,
      required: true,
    },
    source: {
      type: String,
      enum: ['suggested', 'manual'],
      required: true,
      default: 'suggested',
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
    collection: 'planned_blocks',
    timestamps: true,
  },
);

plannedBlockSchema.index({ userId: 1, clientUuid: 1 }, { unique: true });
plannedBlockSchema.index({ userId: 1, startAt: 1, endAt: 1 });
plannedBlockSchema.index({ userId: 1, taskId: 1 });

export const PlannedBlockModel: Model<PlannedBlockDocument> =
  (mongoose.models['PlannedBlock'] as Model<PlannedBlockDocument> | undefined) ??
  mongoose.model<PlannedBlockDocument>('PlannedBlock', plannedBlockSchema);
