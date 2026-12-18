import { z } from 'zod';
import { TaskPrioritySchema, UuidSchema } from './common.js';

export const TaskRecommendationDtoSchema = z.object({
  taskId: z.string(),
  title: z.string(),
  category: z.string(),
  priority: TaskPrioritySchema,
  dueAt: z.iso.datetime().nullable(),
  remainingEffortMinutes: z.number().int().nullable(),
  totalScore: z.number().min(0).max(1),
  scoreBreakdown: z.object({
    deadlineUrgency: z.number(),
    priority: z.number(),
    downstreamImpact: z.number(),
    windowFit: z.number(),
    deadlineRisk: z.number(),
    existingProgress: z.number(),
  }),
  reasons: z.array(z.string()),
});

export type TaskRecommendationDto = z.infer<typeof TaskRecommendationDtoSchema>;

export const SuggestedWorkBlockDtoSchema = z.object({
  taskId: z.string(),
  taskTitle: z.string(),
  dateKey: z.string(),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  durationMinutes: z.number().int().min(1),
  reason: z.string(),
});

export type SuggestedWorkBlockDto = z.infer<typeof SuggestedWorkBlockDtoSchema>;

export const SuggestedScheduleDataSchema = z.object({
  suggestedBlocks: z.array(SuggestedWorkBlockDtoSchema),
  unscheduledTaskIds: z.array(z.string()),
});

export type SuggestedScheduleData = z.infer<typeof SuggestedScheduleDataSchema>;

export const CreatePlannedBlockRequestSchema = z
  .object({
    clientUuid: UuidSchema.optional(),
    taskId: z.string().trim().min(1),
    startAt: z.iso.datetime({ offset: true }),
    endAt: z.iso.datetime({ offset: true }),
    source: z.enum(['suggested', 'manual']).default('suggested'),
    notes: z.string().trim().max(1000).default(''),
  })
  .strict()
  .refine((b) => Date.parse(b.endAt) > Date.parse(b.startAt), {
    message: 'Block end time must be after start time',
  });

export type CreatePlannedBlockRequest = z.infer<typeof CreatePlannedBlockRequestSchema>;

export const BatchCreatePlannedBlocksRequestSchema = z
  .object({
    blocks: z.array(CreatePlannedBlockRequestSchema).min(1).max(50),
  })
  .strict();

export type BatchCreatePlannedBlocksRequest = z.infer<
  typeof BatchCreatePlannedBlocksRequestSchema
>;

export const UpdatePlannedBlockRequestSchema = z
  .object({
    version: z.number().int().min(1),
    startAt: z.iso.datetime({ offset: true }).optional(),
    endAt: z.iso.datetime({ offset: true }).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export type UpdatePlannedBlockRequest = z.infer<typeof UpdatePlannedBlockRequestSchema>;

export const PlannedBlockDtoSchema = z.object({
  id: z.string(),
  clientUuid: UuidSchema,
  taskId: z.string(),
  taskTitle: z.string(),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  durationMinutes: z.number().int().min(1),
  source: z.enum(['suggested', 'manual']),
  notes: z.string(),
  version: z.number().int().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type PlannedBlockDto = z.infer<typeof PlannedBlockDtoSchema>;
