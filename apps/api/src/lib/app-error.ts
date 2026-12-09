import { TR_ERROR_MESSAGES, type ApiErrorDetail, type ErrorCode } from '@kiracim/shared';

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: ApiErrorDetail[];

  constructor(code: ErrorCode, statusCode: number, message?: string, details?: ApiErrorDetail[]) {
    super(message ?? TR_ERROR_MESSAGES[code]);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    if (details !== undefined) {
      this.details = details;
    }
  }
}
