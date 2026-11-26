import { env } from './env.js';

export const REFRESH_COOKIE = 'rt';

// Scoped to /api/auth so the cookie is never sent to any other endpoint.
const base = () => ({
  httpOnly: true,
  secure: env.isProd || env.COOKIE_SAMESITE === 'none',
  sameSite: env.COOKIE_SAMESITE,
  path: '/api/auth',
});

export const setRefreshCookie = (res, token) =>
  res.cookie(REFRESH_COOKIE, token, { ...base(), maxAge: env.refreshTtlSec * 1000 });

export const clearRefreshCookie = (res) => res.clearCookie(REFRESH_COOKIE, base());
