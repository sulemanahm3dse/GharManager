import { type ErrorCode, isErrorCode } from '@gharmanager/shared';
import { t } from '@/lib/i18n/t';

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | string,
    message: string,
    readonly status: number,
    readonly requestId?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isUnauthorized() {
    return this.status === 401 || this.code === 'UNAUTHORIZED';
  }
}

export function errorMessageKey(code: string): string {
  if (isErrorCode(code)) {
    return `error.${code}`;
  }
  return 'error.INTERNAL_ERROR';
}

/** UI text for a failed request: mapped message when known, otherwise the server message. */
export function errorText(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (error instanceof ApiError) {
    return t(errorMessageKey(error.code), error.message || fallback);
  }
  return fallback;
}
