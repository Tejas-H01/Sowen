import { describe, expect, it } from 'vitest';
import {
  ChangePasswordRequestSchema,
  CreateTaskRequestSchema,
  HealthResponseSchema,
  IanaTimezoneSchema,
  ReadyResponseSchema,
  RegisterRequestSchema,
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TaskCategorySchema,
  UpdateProfileRequestSchema,
  UuidSchema,
} from '../src/index.js';

describe('@sowen/contracts', () => {
  it('exposes the confirmed starter task categories and priorities', () => {
    expect(TASK_CATEGORIES).toEqual(['Study', 'Work', 'Personal', 'Health', 'Other']);
    expect(TASK_PRIORITIES).toEqual(['low', 'medium', 'high']);
    expect(TaskCategorySchema.parse('Study')).toBe('Study');
    expect(() => TaskCategorySchema.parse('Finance')).toThrow();
  });

  it('validates UUIDs and IANA timezones', () => {
    expect(UuidSchema.safeParse('550e8400-e29b-41d4-a716-446655440000').success).toBe(true);
    expect(UuidSchema.safeParse('not-a-uuid').success).toBe(false);

    expect(IanaTimezoneSchema.safeParse('Asia/Kolkata').success).toBe(true);
    expect(IanaTimezoneSchema.safeParse('UTC').success).toBe(true);
    expect(IanaTimezoneSchema.safeParse('Mars/Olympus').success).toBe(false);
  });

  it('rejects client-supplied owner IDs on strict task payloads', () => {
    const valid = CreateTaskRequestSchema.safeParse({
      title: 'Finish OS assignment',
      category: 'Study',
      priority: 'high',
    });
    expect(valid.success).toBe(true);

    const injectedOwner = CreateTaskRequestSchema.safeParse({
      title: 'Finish OS assignment',
      userId: '507f1f77bcf86cd799439011',
    });
    expect(injectedOwner.success).toBe(false);
  });

  it('validates auth, profile email change password requirement, and password change schemas', () => {
    expect(
      RegisterRequestSchema.safeParse({
        email: '  Student@Example.COM ',
        password: 'password123',
        displayName: 'Alex',
        timezone: 'Asia/Kolkata',
      }).success,
    ).toBe(true);

    expect(
      UpdateProfileRequestSchema.safeParse({
        email: 'new@example.com',
      }).success,
    ).toBe(false);

    expect(
      ChangePasswordRequestSchema.safeParse({
        currentPassword: 'same-password-1',
        newPassword: 'same-password-1',
      }).success,
    ).toBe(false);
  });

  it('validates health and readiness response envelopes', () => {
    const health = HealthResponseSchema.safeParse({
      ok: true,
      data: {
        status: 'ok',
        service: 'sowen-api',
        uptimeSeconds: 12.5,
        timestamp: '2026-12-18T14:00:00.000Z',
      },
      requestId: 'req-123',
    });
    expect(health.success).toBe(true);

    const ready = ReadyResponseSchema.safeParse({
      ok: true,
      data: {
        status: 'ready',
        checks: { mongodb: 'connected' },
        timestamp: '2026-12-18T14:00:00.000Z',
      },
    });
    expect(ready.success).toBe(true);
  });
});
