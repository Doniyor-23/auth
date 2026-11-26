import bcrypt from 'bcryptjs';
import { env } from '../env.js';
import { AppError } from '../errors.js';
import { generateCode, hashCode, safeEqualHex, sha256, uuid } from '../crypto.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../tokens.js';
import { User, publicUser } from '../models/User.js';
import { Session } from '../models/Session.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { EmailVerification } from '../models/EmailVerification.js';
import { sendVerificationEmail } from './email.service.js';

const BCRYPT_ROUNDS = 12;
const CODE_TTL_MINUTES = 5;
const CODE_TTL_MS = CODE_TTL_MINUTES * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 15 * 60 * 1000;

// Used so "unknown email" costs the same time as "wrong password".
const DUMMY_HASH = bcrypt.hashSync('timing-equalizer-password', BCRYPT_ROUNDS);

const invalidCredentials = () => new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');

export function inactivityInfo(lastActivityAt, now = new Date()) {
  const elapsed = now.getTime() - new Date(lastActivityAt).getTime();
  return {
    timeoutMs: env.inactivityMs,
    remainingMs: Math.max(0, Math.min(env.inactivityMs, env.inactivityMs - elapsed)),
  };
}

const isInactive = (session, now = new Date()) =>
  now.getTime() - new Date(session.lastActivityAt).getTime() > env.inactivityLimitMs;

/* ------------------------------------------------------------------ */
/* Email verification                                                  */
/* ------------------------------------------------------------------ */

async function issueAndSendCode(email) {
  const now = new Date();
  const existing = await EmailVerification.findOne({ email }).select('lastSentAt');
  if (existing?.lastSentAt) {
    const wait = RESEND_COOLDOWN_MS - (now - existing.lastSentAt);
    if (wait > 0) {
      const retryAfterSeconds = Math.ceil(wait / 1000);
      throw new AppError(429, 'RESEND_COOLDOWN', `Please wait ${retryAfterSeconds}s before requesting a new code.`, {
        retryAfterSeconds,
      });
    }
  }

  const code = generateCode();
  await EmailVerification.findOneAndUpdate(
    { email },
    {
      $set: {
        codeHash: hashCode(email, code),
        expiresAt: new Date(now.getTime() + CODE_TTL_MS),
        attempts: 0,
        verifiedAt: null,
        lastSentAt: now,
      },
    },
    { upsert: true, setDefaultsOnInsert: true }
  );

  try {
    await sendVerificationEmail({ to: email, code, minutes: CODE_TTL_MINUTES });
  } catch (err) {
    // Failed send must not burn the user's cooldown.
    await EmailVerification.updateOne({ email }, { $set: { lastSentAt: new Date(0) } });
    if (err instanceof AppError) throw err; // already mapped from the Resend error (clear user message)
    console.error('[auth] verification email failed:', err?.name); // never log address / code
    throw new AppError(502, 'EMAIL_SEND_FAILED', 'We could not send the verification email. Please try again.');
  }
}

export async function register({ name, email, password }) {
  const existing = await User.findOne({ email }).select('_id isEmailVerified');
  if (existing?.isEmailVerified) {
    throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  if (existing) {
    // Unverified leftover: let the real owner take it over; no duplicate accounts.
    await User.updateOne({ _id: existing._id, isEmailVerified: false }, { $set: { name, password: passwordHash } });
  } else {
    try {
      await User.create({ name, email, password: passwordHash });
    } catch (err) {
      if (err?.code === 11000) throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
      throw err;
    }
  }

  await issueAndSendCode(email);
}

export async function resendCode({ email }) {
  const user = await User.findOne({ email }).select('isEmailVerified');
  if (!user || user.isEmailVerified) return; // same response either way (no enumeration)
  await issueAndSendCode(email);
}

export async function verifyEmail({ email, code }) {
  // Atomic increment BEFORE comparing: parallel guesses cannot bypass the attempt limit.
  const rec = await EmailVerification.findOneAndUpdate(
    { email, verifiedAt: null },
    { $inc: { attempts: 1 } },
    { new: true }
  );
  if (!rec) throw new AppError(400, 'INVALID_CODE', 'Invalid verification code.');
  if (rec.expiresAt <= new Date()) {
    throw new AppError(400, 'CODE_EXPIRED', 'This code has expired. Please request a new one.');
  }
  if (rec.attempts > MAX_CODE_ATTEMPTS) {
    throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many incorrect attempts. Please request a new code.');
  }
  if (!safeEqualHex(hashCode(email, code), rec.codeHash)) {
    throw new AppError(400, 'INVALID_CODE', 'Invalid verification code.', {
      attemptsLeft: Math.max(0, MAX_CODE_ATTEMPTS - rec.attempts),
    });
  }

  const upd = await User.updateOne({ email }, { $set: { isEmailVerified: true } });
  if (!upd.matchedCount) throw new AppError(400, 'INVALID_CODE', 'Invalid verification code.');
  await EmailVerification.updateOne({ _id: rec._id }, { $set: { verifiedAt: new Date() } });
}

/* ------------------------------------------------------------------ */
/* Sessions & tokens                                                   */
/* ------------------------------------------------------------------ */

async function issueRefreshToken({ userId, sessionId }) {
  const token = signRefreshToken({ userId, sessionId, jti: uuid() });
  await RefreshToken.create({
    userId,
    sessionId,
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + env.refreshTtlSec * 1000),
  });
  return token;
}

export async function revokeSession(sessionId, reason) {
  const now = new Date();
  await Session.updateOne({ sessionId, revokedAt: null }, { $set: { revokedAt: now, revokedReason: reason } });
  await RefreshToken.updateMany({ sessionId, revokedAt: null }, { $set: { revokedAt: now } });
}

async function startSession(user, meta) {
  const now = new Date();
  const sessionId = uuid();
  await Session.create({
    sessionId,
    userId: user._id,
    userAgent: meta.userAgent,
    lastActivityAt: now,
    expiresAt: new Date(now.getTime() + env.refreshTtlSec * 1000),
  });
  const refreshToken = await issueRefreshToken({ userId: user._id, sessionId });
  return {
    refreshToken,
    accessToken: signAccessToken({ userId: user._id, role: user.role, sessionId }),
    user: publicUser(user),
    inactivity: inactivityInfo(now, now),
  };
}

export async function login({ email, password }, meta) {
  const user = await User.findOne({ email }).select('+password +failedLoginAttempts +lockUntil');
  const locked = Boolean(user?.lockUntil && user.lockUntil > new Date());
  const ok = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);

  if (!user || locked || !ok) {
    if (user && !locked && !ok) {
      const upd = await User.findByIdAndUpdate(user._id, { $inc: { failedLoginAttempts: 1 } }, { new: true }).select(
        '+failedLoginAttempts'
      );
      if (upd.failedLoginAttempts >= MAX_FAILED_LOGINS) {
        await User.updateOne(
          { _id: user._id },
          { $set: { lockUntil: new Date(Date.now() + LOCK_MS), failedLoginAttempts: 0 } }
        );
      }
    }
    throw invalidCredentials(); // identical response: unknown email / wrong password / locked
  }

  if (!user.isEmailVerified) {
    throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Please verify your email before logging in.');
  }

  if (user.failedLoginAttempts || user.lockUntil) {
    await User.updateOne({ _id: user._id }, { $set: { failedLoginAttempts: 0, lockUntil: null } });
  }
  return startSession(user, meta);
}

export async function refresh(token, meta) {
  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token.');
  }

  const record = await RefreshToken.findOne({ tokenHash: sha256(token) });
  if (!record || String(record.userId) !== payload.sub || record.sessionId !== payload.sid) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token.');
  }

  // Reuse detection: an already-rotated/revoked token showed up again -> kill the whole family.
  if (record.revokedAt) {
    await revokeSession(record.sessionId, 'refresh_token_reuse');
    throw new AppError(401, 'REFRESH_TOKEN_REUSED', 'Session invalidated. Please log in again.');
  }

  const session = await Session.findOne({ sessionId: record.sessionId });
  const now = new Date();
  if (!session || session.revokedAt || session.expiresAt <= now) {
    throw new AppError(401, 'SESSION_EXPIRED', 'Your session has expired. Please log in again.');
  }
  if (isInactive(session, now)) {
    await revokeSession(session.sessionId, 'inactivity');
    throw new AppError(401, 'SESSION_INACTIVE', 'Your session has expired due to inactivity. Please log in again.');
  }
  // Soft device binding: a stolen cookie replayed from a different browser is rejected.
  if (session.userAgent && meta.userAgent && session.userAgent !== meta.userAgent) {
    await revokeSession(session.sessionId, 'user_agent_mismatch');
    throw new AppError(401, 'SESSION_REVOKED', 'Session invalidated. Please log in again.');
  }

  const user = await User.findById(record.userId);
  if (!user || !user.isEmailVerified) {
    await revokeSession(session.sessionId, 'user_invalid');
    throw new AppError(401, 'SESSION_REVOKED', 'Session invalidated. Please log in again.');
  }

  // Atomic rotation: only ONE concurrent request can consume this token.
  const consumed = await RefreshToken.findOneAndUpdate(
    { _id: record._id, revokedAt: null },
    { $set: { revokedAt: now } }
  );
  if (!consumed) {
    await revokeSession(session.sessionId, 'refresh_token_reuse');
    throw new AppError(401, 'REFRESH_TOKEN_REUSED', 'Session invalidated. Please log in again.');
  }

  const newRefresh = await issueRefreshToken({ userId: user._id, sessionId: session.sessionId });
  await Session.updateOne(
    { sessionId: session.sessionId },
    { $set: { expiresAt: new Date(now.getTime() + env.refreshTtlSec * 1000) } }
  );
  // NOTE: refresh deliberately does NOT touch lastActivityAt -> reload cannot reset the inactivity clock.

  return {
    refreshToken: newRefresh,
    accessToken: signAccessToken({ userId: user._id, role: user.role, sessionId: session.sessionId }),
    user: publicUser(user),
    inactivity: inactivityInfo(session.lastActivityAt, now),
  };
}

export async function logout(token) {
  if (!token) return;
  // Lookup by hash only: no need to trust/verify the JWT, and expired tokens can still log out.
  const rec = await RefreshToken.findOne({ tokenHash: sha256(token) }).select('sessionId');
  if (rec) await revokeSession(rec.sessionId, 'logout');
}

export async function logoutAll(userId) {
  const now = new Date();
  await Session.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: now, revokedReason: 'logout_all' } });
  await RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: now } });
}

/** Heartbeat from the frontend when the user is genuinely active. */
export async function touchActivity(sessionId) {
  await Session.updateOne({ sessionId, revokedAt: null }, { $set: { lastActivityAt: new Date() } });
}

/** Used by the authenticate middleware on every protected request. */
export async function assertSessionActive(sessionId) {
  const session = await Session.findOne({ sessionId }).lean();
  const now = new Date();
  if (!session || session.revokedAt) {
    throw new AppError(401, 'SESSION_REVOKED', 'Session is no longer valid. Please log in again.');
  }
  if (session.expiresAt <= now) {
    throw new AppError(401, 'SESSION_EXPIRED', 'Your session has expired. Please log in again.');
  }
  if (isInactive(session, now)) {
    await revokeSession(sessionId, 'inactivity');
    throw new AppError(401, 'SESSION_INACTIVE', 'Your session has expired due to inactivity. Please log in again.');
  }
  return session;
}
