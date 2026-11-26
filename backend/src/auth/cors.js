import cors from 'cors';
import { env } from './env.js';

/** Use this GLOBALLY for your other API routes too, so Authorization + credentials work. */
export const corsMiddleware = cors({
  origin: env.clientOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  maxAge: 600,
});
