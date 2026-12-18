import type { Response } from 'express';
import type { ApiErrorCode, ApiErrorResponse, ApiSuccessResponse } from '@sowen/contracts';
import type { ErrorDetail } from '../errors/AppError.js';

export function sendSuccess<T>(res: Response, statusCode: number, data: T): void {
  const payload: ApiSuccessResponse<T> = {
    ok: true,
    data,
  };
  const requestId = res.locals['requestId'];
  if (typeof requestId === 'string') {
    payload.requestId = requestId;
  }
  res.status(statusCode).json(payload);
}

export function sendError(
  res: Response,
  statusCode: number,
  code: ApiErrorCode,
  message: string,
  details?: ErrorDetail[],
): void {
  const payload: ApiErrorResponse = {
    ok: false,
    error: {
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
    },
  };
  const requestId = res.locals['requestId'];
  if (typeof requestId === 'string') {
    payload.requestId = requestId;
  }
  res.status(statusCode).json(payload);
}
