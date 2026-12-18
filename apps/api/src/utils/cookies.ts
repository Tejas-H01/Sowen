import type { Response } from 'express';

export const REFRESH_COOKIE_NAME = 'sowen_refresh';
export const CSRF_COOKIE_NAME = 'sowen_csrf';

export interface CookieConfig {
  secure: boolean;
  refreshTtlDays: number;
}

export function setAuthCookies(
  res: Response,
  refreshToken: string,
  csrfToken: string,
  config: CookieConfig,
): void {
  const maxAgeMs = config.refreshTtlDays * 24 * 60 * 60 * 1000;

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: config.secure,
    sameSite: 'lax',
    path: '/api/v1/auth',
    maxAge: maxAgeMs,
  });

  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure: config.secure,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeMs,
  });
}

export function clearAuthCookies(res: Response, secure: boolean): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api/v1/auth',
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure,
    sameSite: 'lax',
    path: '/',
  });
}
