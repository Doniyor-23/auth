import 'dotenv/config';
import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    MONGODB_URI: z.string().min(1),
    JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'must be at least 32 characters'),
    CLIENT_URL: z.string().url(),
    SERVER_URL: z.string().url(),
    OTP_SECRET: z.string().min(32, 'must be at least 32 characters'),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().optional(),
    COOKIE_SAMESITE: z.enum(['strict', 'lax', 'none']).default('strict'),
    INACTIVITY_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(60),
    INACTIVITY_GRACE_SECONDS: z.coerce.number().int().min(0).default(15),
  })
  .superRefine((v, ctx) => {
    if (v.JWT_ACCESS_SECRET === v.JWT_REFRESH_SECRET) {
      ctx.addIssue({ code: 'custom', message: 'JWT secrets must differ', path: ['JWT_REFRESH_SECRET'] });
    }
    if (v.NODE_ENV !== 'test') {
      if (!v.RESEND_API_KEY) ctx.addIssue({ code: 'custom', message: 'required', path: ['RESEND_API_KEY'] });
      if (!v.EMAIL_FROM) ctx.addIssue({ code: 'custom', message: 'required', path: ['EMAIL_FROM'] });
    }
    if ([v.JWT_ACCESS_SECRET, v.JWT_REFRESH_SECRET].includes(v.OTP_SECRET)) {
      ctx.addIssue({ code: 'custom', message: 'OTP_SECRET must differ from the JWT secrets', path: ['OTP_SECRET'] });
    }
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Print only variable names + messages, never values.
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Invalid auth environment configuration:\n${lines}`);
}

const e = parsed.data;

export const env = {
  ...e,
  isProd: e.NODE_ENV === 'production',
  clientOrigin: new URL(e.CLIENT_URL).origin,
  accessTtlSec: 15 * 60,
  refreshTtlSec: 7 * 24 * 60 * 60,
  inactivityMs: e.INACTIVITY_TIMEOUT_SECONDS * 1000,
  inactivityLimitMs: (e.INACTIVITY_TIMEOUT_SECONDS + e.INACTIVITY_GRACE_SECONDS) * 1000,
};
