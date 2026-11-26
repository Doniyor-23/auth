import { env } from '../env.js';
import { AppError } from '../errors.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF protection for cookie-based endpoints (refresh/logout/login).
 *  1. Origin must be exactly our frontend (browsers always send it on cross-site POSTs).
 *  2. A custom header is required: a cross-site form/img cannot set it, and a cross-site
 *     fetch would need a CORS preflight, which our CORS policy only allows for CLIENT_URL.
 *  3. The refresh cookie is SameSite (strict by default).
 */
export const csrfGuard = (req, _res, next) => {
  if (SAFE.has(req.method)) return next();
  if (req.get('origin') !== env.clientOrigin || req.get('x-requested-with') !== 'XMLHttpRequest') {
    return next(new AppError(403, 'CSRF_REJECTED', 'Request rejected.'));
  }
  next();
};
