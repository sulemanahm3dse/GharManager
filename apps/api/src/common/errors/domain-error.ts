import { type ErrorCode, ErrorCodes } from '@gharmanager/shared';

export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode | string,
    message: string,
    readonly statusCode = 400,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'DomainError';
  }

  static notFound(message = 'Resource not found') {
    return new DomainError(ErrorCodes.NOT_FOUND, message, 404);
  }

  static unauthorized(message = 'Unauthorized') {
    return new DomainError(ErrorCodes.UNAUTHORIZED, message, 401);
  }

  static forbidden(message = 'Forbidden') {
    return new DomainError(ErrorCodes.FORBIDDEN, message, 403);
  }

  static conflict(code: string, message: string, details?: Record<string, unknown>) {
    return new DomainError(code, message, 409, details);
  }

  static validation(message: string, details?: Record<string, unknown>) {
    return new DomainError(ErrorCodes.VALIDATION_FAILED, message, 422, details);
  }
}
