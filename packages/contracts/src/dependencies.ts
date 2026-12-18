import { z } from 'zod';
import { TaskStatusSchema } from './common.js';

export const DependencyNodeRefSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: TaskStatusSchema,
  isDeleted: z.boolean(),
});

export type DependencyNodeRef = z.infer<typeof DependencyNodeRefSchema>;

export const TaskDependencySummarySchema = z.object({
  dependsOnTaskIds: z.array(z.string()),
  isBlocked: z.boolean(),
  isActionable: z.boolean(),
  blockingReasons: z.array(z.string()),
  downstreamCount: z.number().int().min(0),
});

export type TaskDependencySummary = z.infer<typeof TaskDependencySummarySchema>;

export const TaskDependenciesDetailDtoSchema = z.object({
  taskId: z.string(),
  isBlocked: z.boolean(),
  isActionable: z.boolean(),
  blockingReasons: z.array(z.string()),
  directPrerequisites: z.array(DependencyNodeRefSchema),
  transitivePrerequisiteIds: z.array(z.string()),
  directDependents: z.array(DependencyNodeRefSchema),
  downstreamImpactIds: z.array(z.string()),
});

export type TaskDependenciesDetailDto = z.infer<typeof TaskDependenciesDetailDtoSchema>;

export const AddTaskPrerequisiteRequestSchema = z
  .object({
    prerequisiteTaskId: z.string().trim().min(1),
  })
  .strict();

export type AddTaskPrerequisiteRequest = z.infer<typeof AddTaskPrerequisiteRequestSchema>;

export const DependencyGraphEdgeSchema = z.object({
  fromTaskId: z.string(),
  toTaskId: z.string(),
});

export const DependencyGraphDataSchema = z.object({
  orderedTaskIds: z.array(z.string()),
  hasCycle: z.boolean(),
  edges: z.array(DependencyGraphEdgeSchema),
  blockedTaskIds: z.array(z.string()),
  actionableTaskIds: z.array(z.string()),
});

export type DependencyGraphData = z.infer<typeof DependencyGraphDataSchema>;
