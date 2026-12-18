import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { ZodError } from 'zod';
import { AppError } from '../errors/AppError.js';
import { sendError } from '../utils/http.js';

interface BodyParserSyntaxError extends SyntaxError {
  status?: number;
  type?: string;
}

export function createErrorHandler(logger: Logger) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    const requestId = res.locals['requestId'];

    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        logger.error({ requestId, code: err.code, path: req.path }, err.message);
      }
      sendError(res, err.statusCode, err.code, err.message, err.details);
      return;
    }

    if (err instanceof ZodError) {
      const details = err.issues.map((issue) => ({
        path: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      sendError(res, 400, 'VALIDATION_ERROR', 'Request validation failed', details);
      return;
    }

    const bodyErr = err as BodyParserSyntaxError;
    if (bodyErr instanceof SyntaxError && bodyErr.status === 400 && bodyErr.type === 'entity.parse.failed') {
      sendError(res, 400, 'VALIDATION_ERROR', 'Malformed JSON request payload');
      return;
    }

    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      sendError(res, 413, 'VALIDATION_ERROR', 'Request payload exceeds size limit');
      return;
    }

    logger.error(
      {
        requestId,
        method: req.method,
        path: req.path,
        errName: err instanceof Error ? err.name : 'UnknownError',
      },
      'Unhandled API error',
    );

    sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
  };
}
