import crypto from 'node:crypto';
import { env } from './env.js';

export const uuid = () => crypto.randomUUID();
export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

/** Cryptographically secure 6-digit code. */
export const generateCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

/**
 * Codes have only 1M possibilities, so a plain hash would be brute-forceable
 * if the DB leaked. HMAC with a server secret (+ email binding) avoids that.
 */
export const hashCode = (email, code) =>
  crypto.createHmac('sha256', env.OTP_SECRET).update(`email-code:${email}:${code}`).digest('hex');

export const safeEqualHex = (a, b) => {
  const A = Buffer.from(a, 'hex');
  const B = Buffer.from(b, 'hex');
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};
