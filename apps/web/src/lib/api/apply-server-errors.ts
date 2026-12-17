import { type FieldValues, type UseFormSetError } from 'react-hook-form';
import { ApiError } from './errors';

type Issue = { path?: string; message?: string };

export function applyServerErrors<T extends FieldValues>(
  setError: UseFormSetError<T>,
  error: unknown,
): boolean {
  if (!(error instanceof ApiError) || error.status !== 422) {
    return false;
  }
  const issues = (error.details?.issues as Issue[] | undefined) ?? [];
  if (issues.length === 0) return false;

  for (const issue of issues) {
    if (!issue.path || !issue.message) continue;
    setError(issue.path as never, { type: 'server', message: issue.message });
  }
  return true;
}
