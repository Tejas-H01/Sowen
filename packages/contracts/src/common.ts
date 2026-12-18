import { z } from 'zod';

export const TASK_CATEGORIES = ['Study', 'Work', 'Personal', 'Health', 'Other'] as const;
export type TaskCategory = (typeof TASK_CATEGORIES)[number];
export const TaskCategorySchema = z.enum(TASK_CATEGORIES);

export const TASK_STATUSES = ['pending', 'completed'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TaskStatusSchema = z.enum(TASK_STATUSES);

export const TASK_PRIORITIES = ['low', 'medium', 'high'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TaskPrioritySchema = z.enum(TASK_PRIORITIES);

export const DEADLINE_CONDITIONS = ['none', 'overdue', 'today', 'upcoming'] as const;
export type DeadlineCondition = (typeof DEADLINE_CONDITIONS)[number];
export const DeadlineConditionSchema = z.enum(DEADLINE_CONDITIONS);

export const UuidSchema = z.uuid();

export const IanaTimezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine(
    (tz) => {
      try {
        Intl.DateTimeFormat(undefined, { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Invalid IANA timezone identifier' },
  );

export const API_ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];
export const ApiErrorCodeSchema = z.enum(API_ERROR_CODES);

export const ApiErrorDetailSchema = z.object({
  path: z.string(),
  message: z.string(),
});

export const ApiErrorResponseSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: ApiErrorCodeSchema,
    message: z.string(),
    details: z.array(ApiErrorDetailSchema).optional(),
  }),
  requestId: z.string().optional(),
});

export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

export function createApiSuccessSchema<T extends z.ZodType>(dataSchema: T) {
  return z.object({
    ok: z.literal(true),
    data: dataSchema,
    requestId: z.string().optional(),
  });
}

export interface ApiSuccessResponse<T> {
  ok: true;
  data: T;
  requestId?: string;
}

export const HealthDataSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('sowen-api'),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.iso.datetime(),
});

export type HealthData = z.infer<typeof HealthDataSchema>;
export const HealthResponseSchema = createApiSuccessSchema(HealthDataSchema);

export const ReadyDataSchema = z.object({
  status: z.enum(['ready', 'not_ready']),
  checks: z.object({
    mongodb: z.enum(['connected', 'disconnected']),
  }),
  timestamp: z.iso.datetime(),
});

export type ReadyData = z.infer<typeof ReadyDataSchema>;
export const ReadyResponseSchema = createApiSuccessSchema(ReadyDataSchema);
