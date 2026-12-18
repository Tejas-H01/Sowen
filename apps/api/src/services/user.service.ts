import type {
  ChangePasswordRequest,
  UpdateProfileRequest,
  UserProfileDto,
} from '@sowen/contracts';
import { AppError } from '../errors/AppError.js';
import { AuthSessionModel } from '../models/AuthSession.model.js';
import { UserModel } from '../models/User.model.js';
import { hashPassword, verifyPassword } from '../utils/crypto.js';
import { toUserProfileDto } from './auth.service.js';

export async function getCurrentUserProfile(userId: string): Promise<UserProfileDto> {
  const user = await UserModel.findById(userId).lean();
  if (!user) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'User profile not found',
    });
  }
  return toUserProfileDto(user);
}

export async function updateCurrentUserProfile(
  userId: string,
  input: UpdateProfileRequest,
): Promise<UserProfileDto> {
  const user = await UserModel.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'User profile not found',
    });
  }

  if (input.email !== undefined && input.email !== user.email) {
    const validPassword = await verifyPassword(input.currentPassword ?? '', user.passwordHash);
    if (!validPassword) {
      throw new AppError({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Current password is incorrect',
      });
    }

    const existingEmail = await UserModel.findOne({
      email: input.email,
      _id: { $ne: user._id },
    })
      .select('_id')
      .lean();

    if (existingEmail) {
      throw new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'Email address is already in use',
      });
    }

    user.email = input.email;
  }

  if (input.displayName !== undefined) {
    user.displayName = input.displayName;
  }
  if (input.timezone !== undefined) {
    user.timezone = input.timezone;
  }

  try {
    await user.save();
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
        message: 'Email address is already in use',
      });
    }
    throw err;
  }

  return toUserProfileDto(user);
}

export async function changeCurrentUserPassword(
  userId: string,
  input: ChangePasswordRequest,
): Promise<{ revokedSessions: number }> {
  const user = await UserModel.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'User profile not found',
    });
  }

  const valid = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!valid) {
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Current password is incorrect',
    });
  }

  user.passwordHash = await hashPassword(input.newPassword);
  await user.save();

  const revokeResult = await AuthSessionModel.updateMany(
    { userId: user._id, status: 'active' },
    { $set: { status: 'revoked', revokedAt: new Date() } },
  );

  return { revokedSessions: revokeResult.modifiedCount };
}
