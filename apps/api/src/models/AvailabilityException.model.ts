import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { DailyTimeWindowDto } from '@sowen/contracts';

export interface AvailabilityExceptionDocument extends Document {
  userId: Types.ObjectId;
  dateKey: string;
  isUnavailable: boolean;
  windows: DailyTimeWindowDto[];
  reason: string;
  createdAt: Date;
  updatedAt: Date;
}

const timeWindowSchema = new Schema<DailyTimeWindowDto>(
  {
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
  },
  { _id: false },
);

const availabilityExceptionSchema = new Schema<AvailabilityExceptionDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    dateKey: {
      type: String,
      required: true,
    },
    isUnavailable: {
      type: Boolean,
      required: true,
      default: false,
    },
    windows: {
      type: [timeWindowSchema],
      default: [],
    },
    reason: {
      type: String,
      default: '',
      trim: true,
    },
  },
  {
    collection: 'availability_exceptions',
    timestamps: true,
  },
);

availabilityExceptionSchema.index({ userId: 1, dateKey: 1 }, { unique: true });

export const AvailabilityExceptionModel: Model<AvailabilityExceptionDocument> =
  (mongoose.models['AvailabilityException'] as Model<AvailabilityExceptionDocument> | undefined) ??
  mongoose.model<AvailabilityExceptionDocument>(
    'AvailabilityException',
    availabilityExceptionSchema,
  );
