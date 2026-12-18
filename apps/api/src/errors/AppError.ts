import type { ApiErrorCode } from '@sowen/contracts';

export interface ErrorDetail {
  path: string;
  message: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly details: ErrorDetail[] | undefined;
  public readonly isOperational: boolean;

  constructor(options: {
    statusCode: number;
    code: ApiErrorCode;
    message: string;
    details?: ErrorDetail[];
    isOperational?: boolean;
  }) {
    super(options.message);
    this.name = 'AppError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
  }
}
