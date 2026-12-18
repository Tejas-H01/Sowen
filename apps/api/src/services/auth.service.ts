import { randomUUID } from 'node:crypto';
import type {
  AuthSessionData,
  LoginRequest,
  RegisterRequest,
  UserProfileDto,
} from '@sowen/contracts';
import { AppError } from '../errors/AppError.js';
import { AuthSessionModel } from '../models/AuthSession.model.js';
import { UserModel, type UserDocument } from '../models/User.model.js';
import {
  generateCsrfToken,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  signAccessToken,
  verifyPassword,
} from '../utils/crypto.js';

// Dummy scrypt hash used to equalize login latency when the email does not exist.
const DUMMY_PASSWORD_HASH =
  'scrypt$16384$8$1$00000000000000000000000000000000$' + '0'.repeat(128);

export interface AuthRuntimeConfig {
  accessSecret: string;
  accessTtlMinutes: number;
  refreshTtlDays: number;
}

export interface IssuedAuthBundle {
  sessionData: AuthSessionData;
  refreshToken: string;
  csrfToken: string;
}

export function toUserProfileDto(user: {
  _id: { toString(): string };
  email: string;
  displayName: string;
  timezone: string;
  createdAt: Date;
  updatedAt: Date;
}): UserProfileDto {
  return {
    id: user._id.toString(),
    email: user.email,
    displayName: user.displayName,
    timezone: user.timezone,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

async function createSessionForUser(
  user: UserDocument,
  config: AuthRuntimeConfig,
  userAgent: string | null,
  familyId: string = randomUUID(),
): Promise<IssuedAuthBundle> {
  const refreshToken = generateOpaqueToken();
  const csrfToken = generateCsrfToken();
  const expiresAt = new Date(Date.now() + config.refreshTtlDays * 24 * 60 * 60 * 1000);

  await AuthSessionModel.create({
    userId: user._id,
    familyId,
    tokenHash: hashToken(refreshToken),
    status: 'active',
    expiresAt,
    revokedAt: null,
    userAgent,
  });

  const accessToken = signAccessToken(
    user._id.toString(),
    config.accessSecret,
    config.accessTtlMinutes,
  );

  return {
    sessionData: {
      user: toUserProfileDto(user),
      accessToken,
    },
    refreshToken,
    csrfToken,
  };
}

export async function registerUser(
  input: RegisterRequest,
  config: AuthRuntimeConfig,
  userAgent: string | null,
): Promise<IssuedAuthBundle> {
  const existing = await UserModel.findOne({ email: input.email }).select('_id').lean();
  if (existing) {
    throw new AppError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'An account with this email already exists',
    });
  }

  const passwordHash = await hashPassword(input.password);

  let user: UserDocument;
  try {
    user = await UserModel.create({
      email: input.email,
      passwordHash,
      displayName: input.displayName,
      timezone: input.timezone,
    });
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: number }).code === 11000
    ) {
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'An account with this email already exists',
      });
    }
    throw err;
  }

  return createSessionForUser(user, config, userAgent);
}

export async function loginUser(
  input: LoginRequest,
  config: AuthRuntimeConfig,
  userAgent: string | null,
): Promise<IssuedAuthBundle> {
  const user = await UserModel.findOne({ email: input.email }).select('+passwordHash');

  if (!user) {
    await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Invalid email or password',
    });
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Invalid email or password',
    });
  }

  return createSessionForUser(user, config, userAgent);
}

export async function refreshAuthSession(
  rawRefreshToken: string | undefined,
  config: AuthRuntimeConfig,
  userAgent: string | null,
): Promise<IssuedAuthBundle> {
  if (!rawRefreshToken) {
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Refresh session missing',
    });
  }

  const tokenHash = hashToken(rawRefreshToken);
  const existingSession = await AuthSessionModel.findOne({ tokenHash });

  if (!existingSession) {
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Invalid refresh session',
    });
  }

  const now = new Date();

  if (existingSession.status !== 'active') {
    await AuthSessionModel.updateMany(
      { familyId: existingSession.familyId, status: 'active' },
      { $set: { status: 'revoked', revokedAt: now } },
    );
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Refresh session has been revoked',
    });
  }

  if (existingSession.expiresAt.getTime() <= now.getTime()) {
    await AuthSessionModel.updateOne(
      { _id: existingSession._id, status: 'active' },
      { $set: { status: 'revoked', revokedAt: now } },
    );
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Refresh session expired',
    });
  }

  const rotated = await AuthSessionModel.findOneAndUpdate(
    { _id: existingSession._id, status: 'active' },
    { $set: { status: 'rotated' } },
    { returnDocument: 'after' },
  );

  if (!rotated) {
    await AuthSessionModel.updateMany(
      { familyId: existingSession.familyId, status: 'active' },
      { $set: { status: 'revoked', revokedAt: now } },
    );
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Refresh session conflict',
    });
  }

  const user = await UserModel.findById(existingSession.userId);
  if (!user) {
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Account not found',
    });
  }

  return createSessionForUser(user, config, userAgent, existingSession.familyId);
}

export async function logoutSession(rawRefreshToken: string | undefined): Promise<void> {
  if (!rawRefreshToken) {
    return;
  }
  const tokenHash = hashToken(rawRefreshToken);
  await AuthSessionModel.updateOne(
    { tokenHash, status: 'active' },
    { $set: { status: 'revoked', revokedAt: new Date() } },
  );
}

export async function logoutAllUserSessions(userId: string): Promise<number> {
  const result = await AuthSessionModel.updateMany(
    { userId, status: 'active' },
    { $set: { status: 'revoked', revokedAt: new Date() } },
  );
  return result.modifiedCount;
}
