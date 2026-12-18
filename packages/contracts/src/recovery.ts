import { z } from 'zod';
import { TaskPrioritySchema } from './common.js';

export const RecoverySuggestionKindSchema = z.enum([
  'reschedule',
  'split',
  'revise_remaining',
  'allocate_block',
  'reprioritize',
  'resolve_prerequisite',
]);

export const RecoverySuggestionItemDtoSchema = z.object({
  kind: RecoverySuggestionKindSchema,
  label: z.string(),
  explanation: z.string(),
  requiresApproval: z.literal(true),
  suggestedDueAt: z.iso.datetime().optional(),
  suggestedPriority: TaskPrioritySchema.optional(),
  suggestedBlockStartAt: z.iso.datetime().optional(),
  suggestedBlockEndAt: z.iso.datetime().optional(),
  suggestedSubtasks: z
    .array(
      z.object({
        title: z.string(),
        estimateMinutes: z.number().int().min(1),
      }),
    )
    .optional(),
  suggestedRemainingMinutes: z.number().int().min(0).optional(),
});

export const OverdueRecoveryReportDtoSchema = z.object({
  overdueCount: z.number().int().min(0),
  blockedOverdueCount: z.number().int().min(0),
  totalBacklogMinutes: z.number().int().min(0),
  availableRecoveryMinutes: z.number().int().min(0),
  impactSummary: z.string(),
  items: z.array(
    z.object({
      taskId: z.string(),
      title: z.string(),
      version: z.number().int().min(1),
      dueAt: z.iso.datetime(),
      overdueHours: z.number().int().min(1),
      remainingEffortMinutes: z.number().int().min(0).nullable(),
      isBlocked: z.boolean(),
      suggestions: z.array(RecoverySuggestionItemDtoSchema),
    }),
  ),
});

export type OverdueRecoveryReportDto = z.infer<typeof OverdueRecoveryReportDtoSchema>;

export const ApplyRecoveryActionRequestSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('reschedule'),
      taskId: z.string().trim().min(1),
      version: z.number().int().min(1),
      dueAt: z.iso.datetime({ offset: true }),
    })
    .strict(),
  z
    .object({
      action: z.literal('reprioritize'),
      taskId: z.string().trim().min(1),
      version: z.number().int().min(1),
      priority: TaskPrioritySchema,
    })
    .strict(),
  z
    .object({
      action: z.literal('revise_remaining'),
      taskId: z.string().trim().min(1),
      version: z.number().int().min(1),
      remainingEffortMinutes: z.number().int().min(0).max(10080),
    })
    .strict(),
  z
    .object({
      action: z.literal('allocate_block'),
      taskId: z.string().trim().min(1),
      version: z.number().int().min(1),
      startAt: z.iso.datetime({ offset: true }),
      endAt: z.iso.datetime({ offset: true }),
    })
    .strict(),
  z
    .object({
      action: z.literal('split'),
      taskId: z.string().trim().min(1),
      version: z.number().int().min(1),
      subtasks: z
        .array(
          z
            .object({
              title: z.string().trim().min(1).max(200),
              estimateMinutes: z.number().int().min(1).max(10080),
            })
            .strict(),
        )
        .min(2)
        .max(5),
    })
    .strict(),
]);

export type ApplyRecoveryActionRequest = z.infer<typeof ApplyRecoveryActionRequestSchema>;
