import { AppError } from '../errors.js';
import { REFRESH_COOKIE, clearRefreshCookie, setRefreshCookie } from '../cookies.js';
import { publicUser } from '../models/User.js';
import * as auth from '../services/auth.service.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const meta = (req) => ({ userAgent: (req.get('user-agent') ?? '').slice(0, 300) });

export const register = wrap(async (req, res) => {
  await auth.register(req.body);
  res.status(201).json({
    success: true,
    message: 'Verification code sent. Check your email.',
    email: req.body.email,
  });
});

export const verifyEmail = wrap(async (req, res) => {
  await auth.verifyEmail(req.body);
  res.json({ success: true, message: 'Email verified. You can now log in.' });
});

export const resendCode = wrap(async (req, res) => {
  await auth.resendCode(req.body);
  // Same answer whether or not the account exists.
  res.json({ success: true, message: 'If this account needs verification, a new code has been sent.' });
});

export const login = wrap(async (req, res) => {
  const { refreshToken, ...payload } = await auth.login(req.body, meta(req));
  setRefreshCookie(res, refreshToken);
  res.json({ success: true, ...payload });
});

export const refresh = wrap(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) throw new AppError(401, 'NO_REFRESH_TOKEN', 'Not logged in.');
  try {
    const { refreshToken, ...payload } = await auth.refresh(token, meta(req));
    setRefreshCookie(res, refreshToken);
    res.json({ success: true, ...payload });
  } catch (err) {
    if (err instanceof AppError && err.status === 401) clearRefreshCookie(res);
    throw err;
  }
});

export const logout = wrap(async (req, res) => {
  await auth.logout(req.cookies?.[REFRESH_COOKIE]);
  clearRefreshCookie(res);
  res.json({ success: true, message: 'Logged out.' });
});

export const logoutAll = wrap(async (req, res) => {
  await auth.logoutAll(req.user._id);
  clearRefreshCookie(res);
  res.json({ success: true, message: 'Logged out from all devices.' });
});

export const me = wrap(async (req, res) => {
  res.json({ success: true, user: publicUser(req.user) });
});

export const activity = wrap(async (req, res) => {
  await auth.touchActivity(req.auth.sessionId);
  res.status(204).end();
});
