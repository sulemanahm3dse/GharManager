import { type Response } from 'express';

export const ACCESS_COOKIE = 'gm_at';
export const REFRESH_COOKIE = 'gm_rt';

const isProd = () => process.env.NODE_ENV === 'production';

export function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string,
): void {
  const secure = isProd();
  res.cookie(ACCESS_COOKIE, accessToken, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api',
    maxAge: 15 * 60 * 1000,
  });
  res.cookie(REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api/v1/auth',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookies(res: Response): void {
  const secure = isProd();
  res.clearCookie(ACCESS_COOKIE, { path: '/api', httpOnly: true, secure, sameSite: 'lax' });
  res.clearCookie(REFRESH_COOKIE, {
    path: '/api/v1/auth',
    httpOnly: true,
    secure,
    sameSite: 'lax',
  });
}
