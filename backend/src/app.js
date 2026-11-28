import express from 'express';
import { applySecurity, mountAuth, corsMiddleware, authenticate, authorize } from './auth/index.js';

const app = express();

applySecurity(app);          // helmet va boshqa xavfsizlik sozlamalari
app.use(corsMiddleware);     // faqat ruxsat etilgan frontend domenlariga ruxsat, cookie bilan
app.options('*', corsMiddleware); // barcha OPTIONS preflight so'rovlarini handle qilish
mountAuth(app);              // /api/auth/*  (register, login, refresh, logout ...)

app.use(express.json());

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// Namuna: o'z route'laringizni himoyalash uchun `authenticate` qo'shing.
app.get('/api/protected-example', authenticate, (req, res) => res.json({ hello: req.user.name }));
app.get('/api/admin-example', authenticate, authorize('admin'), (_req, res) => res.json({ ok: true }));

export default app;
