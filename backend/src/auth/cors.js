import cors from 'cors';
import { env } from './env.js';

const allowedOrigins = new Set(env.clientOrigins);

/** Use this GLOBALLY for your other API routes too, so Authorization + credentials work. */
export const corsMiddleware = cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  maxAge: 600,
});
