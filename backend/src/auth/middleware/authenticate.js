import { AppError } from '../errors.js';
import { jwt, verifyAccessToken } from '../tokens.js';
import { User } from '../models/User.js';
import { assertSessionActive } from '../services/auth.service.js';
import { errorHandler } from './errorHandler.js';

/** Protects ANY route. Checks signature, expiry, live session, inactivity and the user. */
export async function authenticate(req, res, next) {
  try {
    const header = req.get('authorization') ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw new AppError(401, 'NO_TOKEN', 'Authentication required.');

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        throw new AppError(401, 'ACCESS_TOKEN_EXPIRED', 'Access token expired.');
      }
      throw new AppError(401, 'INVALID_ACCESS_TOKEN', 'Invalid access token.');
    }

    await assertSessionActive(payload.sid); // logout / inactivity are enforced HERE, server-side

    const user = await User.findById(payload.sub);
    if (!user || !user.isEmailVerified) throw new AppError(401, 'SESSION_REVOKED', 'Please log in again.');

    req.user = user;
    req.auth = { sessionId: payload.sid };
    next();
  } catch (err) {
    // Respond with our JSON error shape even on routes outside /api/auth.
    errorHandler(err, req, res, next);
  }
}

/** Role check — use AFTER authenticate: router.get('/x', authenticate, authorize('admin'), handler) */
export const authorize =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user?.role) ? next() : errorHandler(new AppError(403, 'FORBIDDEN', 'You do not have access.'), req, res, next);
