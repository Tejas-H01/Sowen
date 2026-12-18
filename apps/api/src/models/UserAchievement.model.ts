import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export interface UserAchievementDocument extends Document {
  userId: Types.ObjectId;
  achievementId: string;
  unlockedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userAchievementSchema = new Schema<UserAchievementDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    achievementId: {
      type: String,
      required: true,
    },
    unlockedAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: 'user_achievements',
    timestamps: true,
  },
);

userAchievementSchema.index({ userId: 1, achievementId: 1 }, { unique: true });

export const UserAchievementModel: Model<UserAchievementDocument> =
  (mongoose.models['UserAchievement'] as Model<UserAchievementDocument> | undefined) ??
  mongoose.model<UserAchievementDocument>('UserAchievement', userAchievementSchema);
