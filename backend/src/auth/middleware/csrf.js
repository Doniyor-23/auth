import { env } from '../env.js';
import { AppError } from '../errors.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
const allowedOrigins = new Set(env.clientOrigins);

/**
 * CSRF protection for cookie-based endpoints (refresh/logout/login).
 *  1. Origin must be an allowed frontend origin (browsers always send it on cross-site POSTs).
 *  2. A custom header is required: a cross-site form/img cannot set it, and a cross-site
 *     fetch would need a CORS preflight, which our CORS policy only allows for allowed origins.
 *  3. The refresh cookie is SameSite (strict in dev, none+secure in cross-site prod).
 */
export const csrfGuard = (req, _res, next) => {
  if (SAFE.has(req.method)) return next();
  if (!allowedOrigins.has(req.get('origin')) || req.get('x-requested-with') !== 'XMLHttpRequest') {
    return next(new AppError(403, 'CSRF_REJECTED', 'Request rejected.'));
  }
  next();
};
