import { z } from 'zod';
import { UuidSchema } from './common.js';
import {
  CreateTaskRequestSchema,
  TaskDtoSchema,
  UpdateTaskRequestSchema,
} from './tasks.js';

export const SyncOperationTypeSchema = z.enum([
  'create',
  'update',
  'complete',
  'reopen',
  'delete',
]);
export type SyncOperationType = z.infer<typeof SyncOperationTypeSchema>;

export const SyncTaskOperationSchema = z.discriminatedUnion('type', [
  z
    .object({
      operationId: UuidSchema,
      clientUuid: UuidSchema,
      type: z.literal('create'),
      payload: CreateTaskRequestSchema.omit({ clientUuid: true }),
    })
    .strict(),
  z
    .object({
      operationId: UuidSchema,
      clientUuid: UuidSchema,
      type: z.literal('update'),
      baseVersion: z.number().int().min(1),
      payload: UpdateTaskRequestSchema.omit({ version: true }),
    })
    .strict(),
  z
    .object({
      operationId: UuidSchema,
      clientUuid: UuidSchema,
      type: z.literal('complete'),
      baseVersion: z.number().int().min(1),
    })
    .strict(),
  z
    .object({
      operationId: UuidSchema,
      clientUuid: UuidSchema,
      type: z.literal('reopen'),
      baseVersion: z.number().int().min(1),
    })
    .strict(),
  z
    .object({
      operationId: UuidSchema,
      clientUuid: UuidSchema,
      type: z.literal('delete'),
      baseVersion: z.number().int().min(1),
    })
    .strict(),
]);

export type SyncTaskOperation = z.infer<typeof SyncTaskOperationSchema>;

export const SyncTasksBatchRequestSchema = z
  .object({
    operations: z.array(SyncTaskOperationSchema).min(1).max(100),
  })
  .strict();

export type SyncTasksBatchRequest = z.infer<typeof SyncTasksBatchRequestSchema>;

export const SyncOperationResultStatusSchema = z.enum(['applied', 'conflict', 'rejected']);

export const SyncOperationResultDtoSchema = z.object({
  operationId: UuidSchema,
  clientUuid: UuidSchema,
  type: SyncOperationTypeSchema,
  status: SyncOperationResultStatusSchema,
  idempotentReplay: z.boolean(),
  message: z.string(),
  task: TaskDtoSchema.nullable(),
});

export type SyncOperationResultDto = z.infer<typeof SyncOperationResultDtoSchema>;

export const SyncTasksBatchResponseDataSchema = z.object({
  results: z.array(SyncOperationResultDtoSchema),
  serverNow: z.iso.datetime(),
});

export type SyncTasksBatchResponseData = z.infer<typeof SyncTasksBatchResponseDataSchema>;

export const SyncPullDataSchema = z.object({
  tasks: z.array(TaskDtoSchema),
  deletedClientUuids: z.array(UuidSchema),
  serverNow: z.iso.datetime(),
});

export type SyncPullData = z.infer<typeof SyncPullDataSchema>;
