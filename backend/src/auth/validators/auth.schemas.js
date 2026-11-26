import { z } from 'zod';

const email = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);

// bcrypt only uses the first 72 BYTES, so cap by bytes, not characters.
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Password is too long (max 72 bytes).')
  .refine((v) => /[a-z]/.test(v), 'Password must contain a lowercase letter.')
  .refine((v) => /[A-Z]/.test(v), 'Password must contain an uppercase letter.')
  .refine((v) => /\d/.test(v), 'Password must contain a digit.');

const code = z.string().trim().regex(/^\d{6}$/, 'Code must be 6 digits.');

// .strict() rejects unexpected keys, e.g. a client trying to send { role: 'admin' }.
export const registerSchema = z.object({ name: z.string().trim().min(2).max(80), email, password }).strict();
export const verifyEmailSchema = z.object({ email, code }).strict();
export const resendCodeSchema = z.object({ email }).strict();
export const loginSchema = z
  .object({ email, password: z.string().min(1).max(200) })
  .strict();
