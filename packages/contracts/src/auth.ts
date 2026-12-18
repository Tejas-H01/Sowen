import { z } from 'zod';
import { IanaTimezoneSchema } from './common.js';

export const EmailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const PasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters');

export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1, 'Display name is required')
  .max(80, 'Display name must be at most 80 characters');

export const RegisterRequestSchema = z
  .object({
    email: EmailSchema,
    password: PasswordSchema,
    displayName: DisplayNameSchema,
    timezone: IanaTimezoneSchema.default('UTC'),
  })
  .strict();

export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z
  .object({
    email: EmailSchema,
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const UserProfileDtoSchema = z.object({
  id: z.string(),
  email: EmailSchema,
  displayName: z.string(),
  timezone: IanaTimezoneSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type UserProfileDto = z.infer<typeof UserProfileDtoSchema>;

export const AuthSessionDataSchema = z.object({
  user: UserProfileDtoSchema,
  accessToken: z.string(),
});

export type AuthSessionData = z.infer<typeof AuthSessionDataSchema>;

export const UpdateProfileRequestSchema = z
  .object({
    displayName: DisplayNameSchema.optional(),
    timezone: IanaTimezoneSchema.optional(),
    email: EmailSchema.optional(),
    currentPassword: z.string().min(1).max(128).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.displayName === undefined &&
      data.timezone === undefined &&
      data.email === undefined
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'At least one profile field must be provided',
        path: [],
      });
    }
    if (data.email !== undefined && !data.currentPassword) {
      ctx.addIssue({
        code: 'custom',
        message: 'Current password is required to change your email address',
        path: ['currentPassword'],
      });
    }
  });

export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;

export const ChangePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: PasswordSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.currentPassword === data.newPassword) {
      ctx.addIssue({
        code: 'custom',
        message: 'New password must be different from your current password',
        path: ['newPassword'],
      });
    }
  });

export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;
