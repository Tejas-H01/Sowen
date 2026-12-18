import { z } from 'zod';

const TimeStringSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, 'Time must be HH:mm (00:00..24:00)');

export const DailyTimeWindowSchema = z
  .object({
    startTime: TimeStringSchema,
    endTime: TimeStringSchema,
  })
  .strict()
  .refine((w) => w.startTime < w.endTime, {
    message: 'End time must be after start time',
  });

export type DailyTimeWindowDto = z.infer<typeof DailyTimeWindowSchema>;

export const WeekdayAvailabilityRuleSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    windows: z.array(DailyTimeWindowSchema).max(6),
  })
  .strict();

export const UpdateAvailabilityPolicyRequestSchema = z
  .object({
    weeklySchedule: z.array(WeekdayAvailabilityRuleSchema).max(7),
    bufferMinutesPerHour: z.number().int().min(0).max(30).default(10),
    defaultBreakMinutes: z.number().int().min(0).max(60).default(5),
  })
  .strict();

export type UpdateAvailabilityPolicyRequest = z.infer<
  typeof UpdateAvailabilityPolicyRequestSchema
>;

export const CreateAvailabilityExceptionRequestSchema = z
  .object({
    dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
    isUnavailable: z.boolean().default(false),
    windows: z.array(DailyTimeWindowSchema).max(6).default([]),
    reason: z.string().trim().max(200).default(''),
  })
  .strict();

export type CreateAvailabilityExceptionRequest = z.infer<
  typeof CreateAvailabilityExceptionRequestSchema
>;

export const AvailabilityPolicyDtoSchema = z.object({
  weeklySchedule: z.array(WeekdayAvailabilityRuleSchema),
  bufferMinutesPerHour: z.number().int(),
  defaultBreakMinutes: z.number().int(),
});

export type AvailabilityPolicyDto = z.infer<typeof AvailabilityPolicyDtoSchema>;

export const AvailabilityExceptionDtoSchema = z.object({
  id: z.string(),
  dateKey: z.string(),
  isUnavailable: z.boolean(),
  windows: z.array(DailyTimeWindowSchema),
  reason: z.string(),
});

export type AvailabilityExceptionDto = z.infer<typeof AvailabilityExceptionDtoSchema>;

export const FeasibilityStatusSchema = z.enum([
  'feasible',
  'at_risk',
  'overloaded',
  'blocked',
  'unestimated',
]);

export const WorkloadFeasibilityReportDtoSchema = z.object({
  horizonDays: z.number().int().min(1),
  totalAvailableMinutes: z.number().int().min(0),
  approvedPlannedMinutes: z.number().int().min(0),
  totalRequiredMinutes: z.number().int().min(0),
  remainingCapacityMinutes: z.number().int().min(0),
  capacityUtilizationRatio: z.number().min(0),
  deficitOrSurplusMinutes: z.number().int(),
  overallStatus: z.enum(['feasible', 'at_risk', 'overloaded']),
  unestimatedTaskCount: z.number().int().min(0),
  blockedTaskCount: z.number().int().min(0),
  atRiskTaskCount: z.number().int().min(0),
  overloadedTaskCount: z.number().int().min(0),
  taskEvaluations: z.array(
    z.object({
      taskId: z.string(),
      title: z.string(),
      feasibilityStatus: FeasibilityStatusSchema,
      remainingEffortMinutes: z.number().int().nullable(),
      allocatedMinutes: z.number().int().min(0),
      unscheduledMinutes: z.number().int().min(0),
      dueAt: z.iso.datetime().nullable(),
      projectedFinishAt: z.iso.datetime().nullable(),
      explanation: z.string(),
    }),
  ),
  summaryExplanation: z.string(),
});

export type WorkloadFeasibilityReportDto = z.infer<typeof WorkloadFeasibilityReportDtoSchema>;
