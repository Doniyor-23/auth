import helmet from 'helmet';
import authRouter from './routes/auth.routes.js';
import { env } from './env.js';

export { env } from './env.js';
export { corsMiddleware } from './cors.js';
export { authenticate, authorize } from './middleware/authenticate.js';
export { User } from './models/User.js';

/** Call once, BEFORE your routes. Skip the helmet() part if you already use it. */
export function applySecurity(app) {
  app.disable('x-powered-by');
  if (env.isProd) app.set('trust proxy', 1); // correct client IPs for rate limiting behind a proxy/CDN
  app.use(helmet());
}

/** Mounts /api/auth/* (register, verify-email, resend-code, login, refresh, logout, logout-all, me, activity). */
export function mountAuth(app) {
  app.use('/api/auth', authRouter);
}
