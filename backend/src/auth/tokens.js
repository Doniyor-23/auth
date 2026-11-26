import jwt from 'jsonwebtoken';
import { env } from './env.js';

const ISSUER = 'app-auth';
const ALG = { algorithms: ['HS256'], issuer: ISSUER };

export function signAccessToken({ userId, role, sessionId }) {
  return jwt.sign({ role, sid: sessionId, typ: 'access' }, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    issuer: ISSUER,
    subject: String(userId),
    expiresIn: env.accessTtlSec,
  });
}

export function verifyAccessToken(token) {
  const p = jwt.verify(token, env.JWT_ACCESS_SECRET, ALG);
  if (p.typ !== 'access') throw new jwt.JsonWebTokenError('wrong token type');
  return p;
}

export function signRefreshToken({ userId, sessionId, jti }) {
  return jwt.sign({ sid: sessionId, jti, typ: 'refresh' }, env.JWT_REFRESH_SECRET, {
    algorithm: 'HS256',
    issuer: ISSUER,
    subject: String(userId),
    expiresIn: env.refreshTtlSec,
  });
}

export function verifyRefreshToken(token) {
  const p = jwt.verify(token, env.JWT_REFRESH_SECRET, ALG);
  if (p.typ !== 'refresh') throw new jwt.JsonWebTokenError('wrong token type');
  return p;
}

export { jwt };
