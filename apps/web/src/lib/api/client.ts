import { env } from '@/config/env';
import { CSRF_HEADER, CSRF_VALUE } from '@/config/constants';
import { ApiError } from './errors';

type ApiClientOptions = {
  method?: string;
  body?: unknown;
  idempotencyKey?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

let refreshPromise: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch(`${env.NEXT_PUBLIC_API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        [CSRF_HEADER]: CSRF_VALUE,
      },
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

const SKIP_REFRESH_PATHS = ['/auth/refresh', '/auth/login', '/auth/register'];

export async function apiClient<T>(path: string, options: ApiClientOptions = {}): Promise<T> {
  const method = options.method ?? (options.body ? 'POST' : 'GET');
  const headers: Record<string, string> = {
    Accept: 'application/json',
    [CSRF_HEADER]: CSRF_VALUE,
    ...options.headers,
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const doFetch = () =>
    fetch(`${env.NEXT_PUBLIC_API_BASE_URL}${path}`, {
      method,
      credentials: 'include',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });

  let response = await doFetch();

  if (response.status === 401 && !SKIP_REFRESH_PATHS.includes(path)) {
    const refreshed = await refreshSession();
    if (refreshed) {
      response = await doFetch();
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = (await response.json().catch(() => null)) as
    | { error?: { code?: string; message?: string; details?: Record<string, unknown>; requestId?: string } }
    | T
    | null;

  if (!response.ok) {
    const err = payload && typeof payload === 'object' && 'error' in payload ? payload.error : null;
    throw new ApiError(
      err?.code ?? 'INTERNAL_ERROR',
      err?.message ?? 'Request failed',
      response.status,
      err?.requestId,
      err?.details,
    );
  }

  return payload as T;
}
