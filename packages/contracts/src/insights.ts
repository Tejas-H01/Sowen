import { z } from 'zod';
import { WorkSessionModeSchema } from './focus.js';

export const InsightsQuerySchema = z
  .object({
    days: z.coerce.number().int().min(1).max(365).default(14),
  })
  .strict();

export const ProductivityInsightsDataSchema = z.object({
  timezone: z.string(),
  startDateKey: z.string(),
  endDateKey: z.string(),
  totalDays: z.number().int().min(1),
  totalTimerSeconds: z.number().int().min(0),
  totalManualSeconds: z.number().int().min(0),
  totalFocusSeconds: z.number().int().min(0),
  completedTasksInRange: z.number().int().min(0),
  currentOverdueCount: z.number().int().min(0),
  completedLateInRange: z.number().int().min(0),
  productiveDaysCount: z.number().int().min(0),
  estimationAccuracy: z.object({
    sampleCount: z.number().int().min(0),
    insufficientData: z.boolean(),
    medianActualToEstimatedRatio: z.number().nullable(),
    meanAbsoluteErrorMinutes: z.number().nullable(),
  }),
  dailySeries: z.array(
    z.object({
      dateKey: z.string(),
      timerFocusSeconds: z.number().int().min(0),
      manualFocusSeconds: z.number().int().min(0),
      totalFocusSeconds: z.number().int().min(0),
      completedTaskCount: z.number().int().min(0),
      completedLateCount: z.number().int().min(0),
    }),
  ),
  byMode: z.array(
    z.object({
      mode: WorkSessionModeSchema,
      sessionCount: z.number().int().min(0),
      totalSeconds: z.number().int().min(0),
    }),
  ),
  byCategory: z.array(
    z.object({
      category: z.string(),
      totalSeconds: z.number().int().min(0),
      completedTaskCount: z.number().int().min(0),
    }),
  ),
  estimateComparisons: z.array(
    z.object({
      taskId: z.string(),
      title: z.string(),
      category: z.string(),
      originalEstimateMinutes: z.number().int().min(1),
      actualEffortMinutes: z.number().int().min(0),
      ratio: z.number().positive(),
    }),
  ),
});

export type ProductivityInsightsData = z.infer<typeof ProductivityInsightsDataSchema>;
