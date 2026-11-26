import { Router } from 'express';
import express from 'express';
import cookieParser from 'cookie-parser';
import { corsMiddleware } from '../cors.js';
import { csrfGuard } from '../middleware/csrf.js';
import { sanitize } from '../middleware/sanitize.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/authenticate.js';
import { errorHandler } from '../middleware/errorHandler.js';
import * as rl from '../middleware/rateLimit.js';
import * as schemas from '../validators/auth.schemas.js';
import * as c from '../controllers/auth.controller.js';

const router = Router();

router.use(corsMiddleware);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.use(express.json({ limit: '10kb' }));
router.use(cookieParser());
router.use(sanitize);
router.use(csrfGuard);

router.post('/register', rl.registerLimiter, validate(schemas.registerSchema), c.register);
router.post('/verify-email', rl.verifyLimiter, validate(schemas.verifyEmailSchema), c.verifyEmail);
router.post('/resend-code', rl.resendLimiter, validate(schemas.resendCodeSchema), c.resendCode);
router.post('/login', rl.loginIpLimiter, rl.loginLimiter, validate(schemas.loginSchema), c.login);
router.post('/refresh', rl.refreshLimiter, c.refresh);
router.post('/logout', c.logout);
router.post('/logout-all', authenticate, c.logoutAll);
router.post('/activity', authenticate, rl.activityLimiter, c.activity);
router.get('/me', authenticate, c.me);

router.use(errorHandler);

export default router;
