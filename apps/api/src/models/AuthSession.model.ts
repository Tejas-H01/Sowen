import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export type AuthSessionStatus = 'active' | 'rotated' | 'revoked';

export interface AuthSessionDocument extends Document {
  userId: Types.ObjectId;
  familyId: string;
  tokenHash: string;
  status: AuthSessionStatus;
  expiresAt: Date;
  revokedAt: Date | null;
  userAgent: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const authSessionSchema = new Schema<AuthSessionDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    familyId: {
      type: String,
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    status: {
      type: String,
      enum: ['active', 'rotated', 'revoked'],
      required: true,
      default: 'active',
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    userAgent: {
      type: String,
      default: null,
    },
  },
  {
    collection: 'auth_sessions',
    timestamps: true,
  },
);

authSessionSchema.index({ userId: 1, status: 1 });
authSessionSchema.index({ familyId: 1 });
authSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthSessionModel: Model<AuthSessionDocument> =
  (mongoose.models['AuthSession'] as Model<AuthSessionDocument> | undefined) ??
  mongoose.model<AuthSessionDocument>('AuthSession', authSessionSchema);
