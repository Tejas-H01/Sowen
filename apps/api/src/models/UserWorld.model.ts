import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface UserWorldDocument extends Document {
  userId: Types.ObjectId;
  totalXp: number;
  level: number;
  unlockedElementIds: string[];
  productiveDateKeys: string[];
  createdAt: Date;
  updatedAt: Date;
}

const userWorldSchema = new Schema<UserWorldDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    totalXp: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    level: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    unlockedElementIds: {
      type: [String],
      default: ['seedling_patch'],
    },
    productiveDateKeys: {
      type: [String],
      default: [],
    },
  },
  {
    collection: 'user_worlds',
    timestamps: true,
  },
);

export const UserWorldModel: Model<UserWorldDocument> =
  (mongoose.models['UserWorld'] as Model<UserWorldDocument> | undefined) ??
  mongoose.model<UserWorldDocument>('UserWorld', userWorldSchema);
