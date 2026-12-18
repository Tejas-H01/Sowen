import { z } from 'zod';
import {
  DeadlineConditionSchema,
  TaskCategorySchema,
  TaskPrioritySchema,
  TaskStatusSchema,
  UuidSchema,
} from './common.js';
import { TaskDependencySummarySchema } from './dependencies.js';
import { TaskEstimationDtoSchema } from './estimation.js';

export const TaskTitleSchema = z
  .string()
  .trim()
  .min(1, 'Task title is required')
  .max(200, 'Task title must be at most 200 characters');

export const TaskDescriptionSchema = z
  .string()
  .trim()
  .max(4000, 'Description must be at most 4000 characters');

export const EstimateMinutesSchema = z
  .number()
  .int('Estimate must be a whole number of minutes')
  .min(1, 'Estimate must be at least 1 minute')
  .max(10080, 'Estimate cannot exceed 7 days (10080 minutes)');

export const CreateTaskRequestSchema = z
  .object({
    clientUuid: UuidSchema.optional(),
    title: TaskTitleSchema,
    description: TaskDescriptionSchema.default(''),
    priority: TaskPrioritySchema.default('medium'),
    category: TaskCategorySchema.default('Personal'),
    dueAt: z.iso.datetime({ offset: true }).nullable().optional(),
    originalEstimateMinutes: EstimateMinutesSchema.nullable().optional(),
  })
  .strict();

export type CreateTaskRequest = z.infer<typeof CreateTaskRequestSchema>;

export const UpdateTaskRequestSchema = z
  .object({
    version: z.number().int().min(1),
    title: TaskTitleSchema.optional(),
    description: TaskDescriptionSchema.optional(),
    priority: TaskPrioritySchema.optional(),
    category: TaskCategorySchema.optional(),
    dueAt: z.iso.datetime({ offset: true }).nullable().optional(),
    originalEstimateMinutes: EstimateMinutesSchema.nullable().optional(),
  })
  .strict();

export type UpdateTaskRequest = z.infer<typeof UpdateTaskRequestSchema>;

export const TaskVersionInputSchema = z
  .object({
    version: z.number().int().min(1).optional(),
  })
  .strict();

export type TaskVersionInput = z.infer<typeof TaskVersionInputSchema>;

export const TASK_SORT_FIELDS = ['dueAt', 'priority', 'createdAt', 'updatedAt'] as const;
export type TaskSortField = (typeof TASK_SORT_FIELDS)[number];

export const TASK_SORT_ORDERS = ['asc', 'desc'] as const;
export type TaskSortOrder = (typeof TASK_SORT_ORDERS)[number];

export const TaskListQuerySchema = z
  .object({
    search: z.string().trim().max(200).optional(),
    status: TaskStatusSchema.optional(),
    priority: TaskPrioritySchema.optional(),
    category: TaskCategorySchema.optional(),
    deadlineCondition: DeadlineConditionSchema.optional(),
    sortBy: z.enum(TASK_SORT_FIELDS).default('dueAt'),
    sortOrder: z.enum(TASK_SORT_ORDERS).default('asc'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type TaskListQuery = z.infer<typeof TaskListQuerySchema>;

export const TaskDtoSchema = z.object({
  id: z.string(),
  clientUuid: UuidSchema,
  title: z.string(),
  description: z.string(),
  priority: TaskPrioritySchema,
  category: TaskCategorySchema,
  status: TaskStatusSchema,
  deadlineCondition: DeadlineConditionSchema,
  dueAt: z.iso.datetime().nullable(),
  originalEstimateMinutes: z.number().int().nullable(),
  actualEffortSeconds: z.number().int().min(0),
  actualEffortMinutes: z.number().int().min(0),
  estimation: TaskEstimationDtoSchema,
  dependencies: TaskDependencySummarySchema,
  completedAt: z.iso.datetime().nullable(),
  version: z.number().int().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type TaskDto = z.infer<typeof TaskDtoSchema>;

export const PaginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});

export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

export const TaskListDataSchema = z.object({
  items: z.array(TaskDtoSchema),
  pagination: PaginationMetaSchema,
});

export type TaskListData = z.infer<typeof TaskListDataSchema>;

export const DashboardCountsSchema = z.object({
  pending: z.number().int().min(0),
  completed: z.number().int().min(0),
  overdue: z.number().int().min(0),
  dueToday: z.number().int().min(0),
  upcoming: z.number().int().min(0),
});

export type DashboardCounts = z.infer<typeof DashboardCountsSchema>;

export const DashboardDataSchema = z.object({
  timezone: z.string(),
  todayDateKey: z.string(),
  counts: DashboardCountsSchema,
  overdueTasks: z.array(TaskDtoSchema),
  dueTodayTasks: z.array(TaskDtoSchema),
  upcomingTasks: z.array(TaskDtoSchema),
  completedTasks: z.array(TaskDtoSchema),
});

export type DashboardData = z.infer<typeof DashboardDataSchema>;
