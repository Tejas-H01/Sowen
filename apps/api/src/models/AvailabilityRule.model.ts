import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { DailyTimeWindowDto } from '@sowen/contracts';

export interface WeekdayRuleSubdoc {
  weekday: number;
  windows: DailyTimeWindowDto[];
}

export interface AvailabilityRuleDocument extends Document {
  userId: Types.ObjectId;
  weeklySchedule: WeekdayRuleSubdoc[];
  bufferMinutesPerHour: number;
  defaultBreakMinutes: number;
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

const weekdayRuleSchema = new Schema<WeekdayRuleSubdoc>(
  {
    weekday: { type: Number, required: true, min: 0, max: 6 },
    windows: { type: [timeWindowSchema], default: [] },
  },
  { _id: false },
);

const availabilityRuleSchema = new Schema<AvailabilityRuleDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    weeklySchedule: {
      type: [weekdayRuleSchema],
      required: true,
      default: [],
    },
    bufferMinutesPerHour: {
      type: Number,
      required: true,
      default: 10,
    },
    defaultBreakMinutes: {
      type: Number,
      required: true,
      default: 5,
    },
  },
  {
    collection: 'availability_rules',
    timestamps: true,
  },
);

export const AvailabilityRuleModel: Model<AvailabilityRuleDocument> =
  (mongoose.models['AvailabilityRule'] as Model<AvailabilityRuleDocument> | undefined) ??
  mongoose.model<AvailabilityRuleDocument>('AvailabilityRule', availabilityRuleSchema);
