import * as erl from 'express-rate-limit';
import { env } from '../env.js';

const rateLimit = erl.rateLimit ?? erl.default;
const ipKey = erl.ipKeyGenerator ?? ((ip) => ip);

const skip = () => env.NODE_ENV === 'test' && process.env.DISABLE_RATE_LIMIT === '1';
const handler = (_req, res) =>
  res.status(429).json({
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' },
  });

const emailOf = (req) => (typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '');
const byIpAndEmail = (req) => `${ipKey(req.ip)}|${emailOf(req)}`;

const make = (opts) => rateLimit({ standardHeaders: 'draft-7', legacyHeaders: false, handler, skip, ...opts });
const MIN = 60 * 1000;

export const registerLimiter = make({ windowMs: 60 * MIN, limit: 10 });
export const loginIpLimiter = make({ windowMs: 15 * MIN, limit: 50 });
export const loginLimiter = make({ windowMs: 15 * MIN, limit: 10, keyGenerator: byIpAndEmail });
export const verifyLimiter = make({ windowMs: 15 * MIN, limit: 10, keyGenerator: byIpAndEmail });
export const resendLimiter = make({ windowMs: 60 * MIN, limit: 5, keyGenerator: byIpAndEmail });
export const refreshLimiter = make({ windowMs: 15 * MIN, limit: 100 });
export const activityLimiter = make({ windowMs: MIN, limit: 60 });
