import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export type RewardSourceType =
  | 'task_completed'
  | 'focus_completed'
  | 'deep_work_milestone'
  | 'achievement';

export interface RewardEventDocument extends Document {
  userId: Types.ObjectId;
  idempotencyKey: string;
  sourceType: RewardSourceType;
  sourceId: string;
  xpAmount: number;
  description: string;
  createdAt: Date;
  updatedAt: Date;
}

const rewardEventSchema = new Schema<RewardEventDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
    },
    sourceType: {
      type: String,
      enum: ['task_completed', 'focus_completed', 'deep_work_milestone', 'achievement'],
      required: true,
    },
    sourceId: {
      type: String,
      required: true,
    },
    xpAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    description: {
      type: String,
      required: true,
    },
  },
  {
    collection: 'reward_events',
    timestamps: true,
  },
);

rewardEventSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
rewardEventSchema.index({ userId: 1, createdAt: -1 });

export const RewardEventModel: Model<RewardEventDocument> =
  (mongoose.models['RewardEvent'] as Model<RewardEventDocument> | undefined) ??
  mongoose.model<RewardEventDocument>('RewardEvent', rewardEventSchema);
