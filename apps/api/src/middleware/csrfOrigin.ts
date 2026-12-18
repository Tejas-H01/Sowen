import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError.js';
import { CSRF_COOKIE_NAME } from '../utils/cookies.js';

function extractOrigin(headerValue: string | undefined): string | null {
  if (!headerValue) {
    return null;
  }
  try {
    return new URL(headerValue).origin;
  } catch {
    return null;
  }
}

export function createCsrfOriginMiddleware(allowedOrigins: readonly string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const requestOrigin =
      extractOrigin(req.header('origin')) ?? extractOrigin(req.header('referer'));

    if (requestOrigin && !allowedOrigins.includes(requestOrigin)) {
      next(
        new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'Request origin is not permitted',
        }),
      );
      return;
    }

    const csrfCookie = req.cookies?.[CSRF_COOKIE_NAME];
    const csrfHeader = req.header('x-csrf-token');

    if (
      typeof csrfCookie !== 'string' ||
      typeof csrfHeader !== 'string' ||
      csrfCookie.length === 0 ||
      csrfCookie.length !== csrfHeader.length
    ) {
      next(
        new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'Missing or invalid CSRF token',
        }),
      );
      return;
    }

    const cookieBuf = Buffer.from(csrfCookie, 'utf8');
    const headerBuf = Buffer.from(csrfHeader, 'utf8');
    if (!timingSafeEqual(cookieBuf, headerBuf)) {
      next(
        new AppError({
          statusCode: 403,
          code: 'FORBIDDEN',
          message: 'Missing or invalid CSRF token',
        }),
      );
      return;
    }

    next();
  };
}
