import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { SyncOperationType } from '@sowen/contracts';

export interface SyncOperationDocument extends Document {
  userId: Types.ObjectId;
  operationId: string;
  entityClientUuid: string;
  operationType: SyncOperationType;
  resultStatus: 'applied' | 'conflict' | 'rejected';
  message: string;
  resultingVersion: number | null;
  createdAt: Date;
  updatedAt: Date;
}

const syncOperationSchema = new Schema<SyncOperationDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    operationId: {
      type: String,
      required: true,
    },
    entityClientUuid: {
      type: String,
      required: true,
    },
    operationType: {
      type: String,
      enum: ['create', 'update', 'complete', 'reopen', 'delete'],
      required: true,
    },
    resultStatus: {
      type: String,
      enum: ['applied', 'conflict', 'rejected'],
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    resultingVersion: {
      type: Number,
      default: null,
    },
  },
  {
    collection: 'sync_operations',
    timestamps: true,
  },
);

syncOperationSchema.index({ userId: 1, operationId: 1 }, { unique: true });
syncOperationSchema.index({ userId: 1, createdAt: -1 });

export const SyncOperationModel: Model<SyncOperationDocument> =
  (mongoose.models['SyncOperation'] as Model<SyncOperationDocument> | undefined) ??
  mongoose.model<SyncOperationDocument>('SyncOperation', syncOperationSchema);
