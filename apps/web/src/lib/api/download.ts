import { env } from '@/config/env';
import { CSRF_HEADER, CSRF_VALUE } from '@/config/constants';
import { ApiError } from './errors';

/** Authenticated binary download (PDF/CSV). Triggers a browser save dialog. */
export async function downloadFile(path: string, fallbackFilename: string): Promise<void> {
  const response = await fetch(`${env.NEXT_PUBLIC_API_BASE_URL}${path}`, {
    method: 'GET',
    credentials: 'include',
    headers: {
      Accept: 'application/pdf,application/octet-stream,*/*',
      [CSRF_HEADER]: CSRF_VALUE,
    },
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      error?: { code?: string; message?: string; details?: Record<string, unknown>; requestId?: string };
    } | null;
    const err = payload?.error;
    throw new ApiError(
      err?.code ?? 'INTERNAL_ERROR',
      err?.message ?? 'Download failed',
      response.status,
      err?.requestId,
      err?.details,
    );
  }

  const disposition = response.headers.get('Content-Disposition') ?? '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match?.[1] ?? fallbackFilename;
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
