import { z } from 'zod';

export const ESTIMATION_CONFIDENCES = [
  'unestimated',
  'cold_start',
  'low',
  'medium',
  'high',
] as const;
export type EstimationConfidence = (typeof ESTIMATION_CONFIDENCES)[number];
export const EstimationConfidenceSchema = z.enum(ESTIMATION_CONFIDENCES);

export const ESTIMATION_BASES = ['unestimated', 'cold_start', 'category', 'user_wide'] as const;
export type EstimationBasis = (typeof ESTIMATION_BASES)[number];
export const EstimationBasisSchema = z.enum(ESTIMATION_BASES);

export const ESTIMATION_FEEDBACK_STATUSES = ['none', 'accepted', 'dismissed'] as const;
export type EstimationFeedbackStatus = (typeof ESTIMATION_FEEDBACK_STATUSES)[number];
export const EstimationFeedbackStatusSchema = z.enum(ESTIMATION_FEEDBACK_STATUSES);

export const TaskEstimationDtoSchema = z.object({
  originalEstimateMinutes: z.number().int().nullable(),
  suggestedAdjustedMinutes: z.number().int().nullable(),
  effectiveEstimateMinutes: z.number().int().nullable(),
  actualEffortMinutes: z.number().int().min(0),
  remainingEffortMinutes: z.number().int().min(0).nullable(),
  isOverEstimate: z.boolean(),
  confidence: EstimationConfidenceSchema,
  basis: EstimationBasisSchema,
  sampleCount: z.number().int().min(0),
  adjustmentFactor: z.number().positive(),
  feedbackStatus: EstimationFeedbackStatusSchema,
  explanation: z.string(),
});

export type TaskEstimationDto = z.infer<typeof TaskEstimationDtoSchema>;

export const AcceptTaskEstimationRequestSchema = z
  .object({
    version: z.number().int().min(1),
    acceptedMinutes: z.number().int().min(1).max(10080).optional(),
  })
  .strict();

export type AcceptTaskEstimationRequest = z.infer<typeof AcceptTaskEstimationRequestSchema>;

export const ReviseRemainingEffortRequestSchema = z
  .object({
    version: z.number().int().min(1),
    remainingEffortMinutes: z.number().int().min(0).max(10080).nullable(),
  })
  .strict();

export type ReviseRemainingEffortRequest = z.infer<typeof ReviseRemainingEffortRequestSchema>;

export const UserEstimationProfileDtoSchema = z.object({
  overallSampleCount: z.number().int().min(0),
  overallFactor: z.number().positive().nullable(),
  overallConfidence: EstimationConfidenceSchema,
  categories: z.array(
    z.object({
      category: z.string(),
      sampleCount: z.number().int().min(0),
      medianRatio: z.number().positive(),
      boundedFactor: z.number().positive(),
      confidence: EstimationConfidenceSchema,
    }),
  ),
});

export type UserEstimationProfileDto = z.infer<typeof UserEstimationProfileDtoSchema>;
