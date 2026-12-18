import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { AppError } from '../errors/AppError.js';
import { UserModel } from '../models/User.model.js';
import { verifyAccessToken } from '../utils/crypto.js';

export function createAuthenticateMiddleware(accessSecret: string) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next(
        new AppError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Authentication required',
        }),
      );
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      next(
        new AppError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Authentication required',
        }),
      );
      return;
    }

    let payload;
    try {
      payload = verifyAccessToken(token, accessSecret);
    } catch {
      next(
        new AppError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Invalid or expired access token',
        }),
      );
      return;
    }

    if (!Types.ObjectId.isValid(payload.sub)) {
      next(
        new AppError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Invalid authentication context',
        }),
      );
      return;
    }

    const user = await UserModel.findById(payload.sub)
      .select('_id email displayName timezone')
      .lean();

    if (!user) {
      next(
        new AppError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Authentication session is no longer valid',
        }),
      );
      return;
    }

    req.auth = {
      userId: user._id.toString(),
      email: user.email,
      displayName: user.displayName,
      timezone: user.timezone,
    };

    next();
  };
}
