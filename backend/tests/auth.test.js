// Integration tests against a real (in-memory) MongoDB. Run: npm test
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'a'.repeat(48);
process.env.JWT_REFRESH_SECRET = 'b'.repeat(48);
process.env.OTP_SECRET = 'c'.repeat(48);
process.env.MONGODB_URI = 'mongodb://placeholder';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.SERVER_URL = 'http://localhost:5000';
process.env.DISABLE_RATE_LIMIT = '1';

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';

const { applySecurity, mountAuth, authenticate, User } = await import('../src/auth/index.js');
const { Session } = await import('../src/auth/models/Session.js');
const { EmailVerification } = await import('../src/auth/models/EmailVerification.js');
const { outbox } = await import('../src/auth/services/email.service.js');

const H = { Origin: 'http://localhost:5173', 'X-Requested-With': 'XMLHttpRequest' };
const PW = 'Str0ngPassw0rd';
let mongod;
let app;

before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  app = express();
  applySecurity(app);
  mountAuth(app);
  app.get('/api/private', authenticate, (req, res) => res.json({ email: req.user.email }));
});
after(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

const codeFor = (email) => outbox.filter((m) => m.to === email).at(-1)?.code;
const rawCookie = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('rt='));
const cookieValue = (res) => rawCookie(res)?.split(';')[0].slice(3);

async function signup(email) {
  await request(app).post('/api/auth/register').set(H).send({ name: 'Test User', email, password: PW }).expect(201);
  await request(app).post('/api/auth/verify-email').set(H).send({ email, code: codeFor(email) }).expect(200);
}
async function login(email) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').set(H).send({ email, password: PW }).expect(200);
  return { agent, res, token: res.body.accessToken };
}
const bearer = (t) => ({ Authorization: `Bearer ${t}` });

test('1-2. register sends a code; password is hashed; response never leaks it', async () => {
  const email = 'a1@test.com';
  const res = await request(app).post('/api/auth/register').set(H).send({ name: 'Ann', email, password: PW }).expect(201);
  assert.ok(!JSON.stringify(res.body).includes(PW));
  assert.match(codeFor(email), /^\d{6}$/);
  const u = await User.findOne({ email }).select('+password');
  assert.notEqual(u.password, PW);
  assert.ok(u.password.startsWith('$2'));
  const ev = await EmailVerification.findOne({ email });
  assert.notEqual(ev.codeHash, codeFor(email));
});

test('role cannot be injected; weak password rejected; operator injection rejected', async () => {
  await request(app).post('/api/auth/register').set(H).send({ name: 'X', email: 'x@test.com', password: PW, role: 'admin' }).expect(400);
  await request(app).post('/api/auth/register').set(H).send({ name: 'Xy', email: 'x@test.com', password: 'weak' }).expect(400);
  await request(app).post('/api/auth/login').set(H).send({ email: { $gt: '' }, password: 'x' }).expect(400);
});

test('3-5. wrong code, expired code, correct code; login blocked until verified', async () => {
  const email = 'b2@test.com';
  await request(app).post('/api/auth/register').set(H).send({ name: 'Bob', email, password: PW }).expect(201);
  await request(app).post('/api/auth/login').set(H).send({ email, password: PW }).expect(403);

  const wrong = codeFor(email) === '000000' ? '111111' : '000000';
  const r = await request(app).post('/api/auth/verify-email').set(H).send({ email, code: wrong }).expect(400);
  assert.equal(r.body.error.code, 'INVALID_CODE');

  await EmailVerification.updateOne({ email }, { expiresAt: new Date(Date.now() - 1000) });
  const e = await request(app).post('/api/auth/verify-email').set(H).send({ email, code: codeFor(email) }).expect(400);
  assert.equal(e.body.error.code, 'CODE_EXPIRED');

  await EmailVerification.updateOne({ email }, { lastSentAt: new Date(0) });
  await request(app).post('/api/auth/resend-code').set(H).send({ email }).expect(200);
  await request(app).post('/api/auth/verify-email').set(H).send({ email, code: codeFor(email) }).expect(200);
  await login(email);
});

test('attempt limit: 5 wrong guesses lock the code even if the 6th is right', async () => {
  const email = 'c3@test.com';
  await request(app).post('/api/auth/register').set(H).send({ name: 'Cy', email, password: PW }).expect(201);
  const right = codeFor(email);
  const wrong = right === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await request(app).post('/api/auth/verify-email').set(H).send({ email, code: wrong }).expect(400);
  await request(app).post('/api/auth/verify-email').set(H).send({ email, code: right }).expect(429);
});

test('duplicate verified email cannot register again; resend cooldown works', async () => {
  const email = 'd4@test.com';
  await signup(email);
  await request(app).post('/api/auth/register').set(H).send({ name: 'Dup', email, password: PW }).expect(409);
  const e2 = 'd4b@test.com';
  await request(app).post('/api/auth/register').set(H).send({ name: 'Dup', email: e2, password: PW }).expect(201);
  await request(app).post('/api/auth/resend-code').set(H).send({ email: e2 }).expect(429);
});

test('6-7. wrong password gives the same generic error as unknown email; correct login sets HttpOnly cookie', async () => {
  const email = 'e5@test.com';
  await signup(email);
  const a = await request(app).post('/api/auth/login').set(H).send({ email, password: 'Wr0ngPassword' }).expect(401);
  const b = await request(app).post('/api/auth/login').set(H).send({ email: 'nobody@test.com', password: PW }).expect(401);
  assert.deepEqual(a.body, b.body);

  const { res } = await login(email);
  assert.ok(res.body.accessToken);
  assert.ok(!('refreshToken' in res.body));
  const cookie = rawCookie(res);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /Path=\/api\/auth/);
  assert.match(cookie, /SameSite=Strict/i);
  assert.ok(!JSON.stringify(res.body).includes('password'));
});

test('account locks after repeated failures (even the right password is refused)', async () => {
  const email = 'f6@test.com';
  await signup(email);
  for (let i = 0; i < 5; i++) await request(app).post('/api/auth/login').set(H).send({ email, password: 'Wr0ngPassword' }).expect(401);
  const r = await request(app).post('/api/auth/login').set(H).send({ email, password: PW }).expect(401);
  assert.equal(r.body.error.code, 'INVALID_CREDENTIALS');
});

test('8. expired access token -> ACCESS_TOKEN_EXPIRED; missing/garbage token rejected', async () => {
  const email = 'g7@test.com';
  await signup(email);
  const { token } = await login(email);
  const { sub, sid } = jwt.decode(token);
  const expired = jwt.sign({ role: 'user', sid, typ: 'access' }, process.env.JWT_ACCESS_SECRET, {
    subject: sub, issuer: 'app-auth', expiresIn: -10,
  });
  const r = await request(app).get('/api/private').set(bearer(expired)).expect(401);
  assert.equal(r.body.error.code, 'ACCESS_TOKEN_EXPIRED');
  await request(app).get('/api/private').expect(401);
  await request(app).get('/api/private').set(bearer('garbage')).expect(401);
  // signed with the REFRESH secret must not work as an access token
  const wrongKey = jwt.sign({ sid, typ: 'access' }, process.env.JWT_REFRESH_SECRET, { subject: sub, issuer: 'app-auth' });
  await request(app).get('/api/private').set(bearer(wrongKey)).expect(401);
});

test('9. refresh rotates the token; replaying the old one revokes the whole family (reuse detection)', async () => {
  const email = 'h8@test.com';
  await signup(email);
  const { agent, res: loginRes, token } = await login(email);
  const oldCookie = cookieValue(loginRes);

  const r1 = await agent.post('/api/auth/refresh').set(H).expect(200);
  assert.ok(r1.body.accessToken);
  assert.notEqual(cookieValue(r1), oldCookie);

  const replay = await request(app).post('/api/auth/refresh').set(H).set('Cookie', `rt=${oldCookie}`).expect(401);
  assert.equal(replay.body.error.code, 'REFRESH_TOKEN_REUSED');

  // the legitimate (newer) token of that family is dead now too, and so is the access token
  await agent.post('/api/auth/refresh').set(H).expect(401);
  await request(app).get('/api/private').set(bearer(token)).expect(401);
});

test('10-11. logout revokes session; old access + refresh tokens stop working', async () => {
  const email = 'i9@test.com';
  await signup(email);
  const { agent, res, token } = await login(email);
  const refreshCookie = cookieValue(res);
  await request(app).get('/api/private').set(bearer(token)).expect(200);
  await agent.post('/api/auth/logout').set(H).expect(200);
  const r = await request(app).get('/api/private').set(bearer(token)).expect(401);
  assert.equal(r.body.error.code, 'SESSION_REVOKED');
  await request(app).post('/api/auth/refresh').set(H).set('Cookie', `rt=${refreshCookie}`).expect(401);
});

test('12. another browser with only a URL / token-in-query gets nothing; stolen cookie from another UA is rejected', async () => {
  const email = 'j10@test.com';
  await signup(email);
  const { token, res } = await login(email);
  await request(app).get(`/api/private?token=${token}&access_token=${token}`).expect(401); // tokens in URL are ignored
  await request(app).post('/api/auth/refresh').set(H).expect(401);                           // no cookie
  await request(app).post('/api/auth/refresh').set(H).set('User-Agent', 'OtherBrowser/1').set('Cookie', `rt=${cookieValue(res)}`).expect(401);
});

test('CSRF: requests without the header or with a foreign Origin are rejected', async () => {
  const email = 'k11@test.com';
  await signup(email);
  const { agent } = await login(email);
  await agent.post('/api/auth/refresh').set({ Origin: 'http://localhost:5173' }).expect(403);
  await agent.post('/api/auth/refresh').set({ ...H, Origin: 'https://evil.example' }).expect(403);
});

test('13. users only see their own data', async () => {
  const a = 'l12@test.com', b = 'm13@test.com';
  await signup(a); await signup(b);
  const ta = (await login(a)).token, tb = (await login(b)).token;
  assert.equal((await request(app).get('/api/auth/me').set(bearer(ta)).expect(200)).body.user.email, a);
  assert.equal((await request(app).get('/api/auth/me').set(bearer(tb)).expect(200)).body.user.email, b);
});

test('14. multiple sessions are independent; logout-all kills them all', async () => {
  const email = 'n14@test.com';
  await signup(email);
  const s1 = await login(email), s2 = await login(email);
  await s1.agent.post('/api/auth/logout').set(H).expect(200);
  await request(app).get('/api/private').set(bearer(s1.token)).expect(401);
  await request(app).get('/api/private').set(bearer(s2.token)).expect(200);
  const s3 = await login(email);
  await request(app).post('/api/auth/logout-all').set(H).set(bearer(s3.token)).expect(200);
  await request(app).get('/api/private').set(bearer(s2.token)).expect(401);
  await request(app).get('/api/private').set(bearer(s3.token)).expect(401);
});

test('15. inactivity: server rejects after the timeout; heartbeat extends; refresh does NOT extend', async () => {
  const email = 'o15@test.com';
  await signup(email);
  const { agent, token } = await login(email);
  const sid = jwt.decode(token).sid;

  // refresh (page reload) must not move lastActivityAt
  await Session.updateOne({ sessionId: sid }, { lastActivityAt: new Date(Date.now() - 30_000) });
  const before = (await Session.findOne({ sessionId: sid })).lastActivityAt.getTime();
  const rr = await agent.post('/api/auth/refresh').set(H).expect(200);
  assert.equal((await Session.findOne({ sessionId: sid })).lastActivityAt.getTime(), before);
  assert.ok(rr.body.inactivity.remainingMs <= 31_000 && rr.body.inactivity.remainingMs > 0);

  // heartbeat moves it
  await request(app).post('/api/auth/activity').set(H).set(bearer(rr.body.accessToken)).expect(204);
  assert.ok((await Session.findOne({ sessionId: sid })).lastActivityAt.getTime() > before + 20_000);

  // idle past limit (60s + 15s grace): both access-protected routes and refresh fail, session revoked
  await Session.updateOne({ sessionId: sid }, { lastActivityAt: new Date(Date.now() - 120_000) });
  const r = await request(app).get('/api/private').set(bearer(rr.body.accessToken)).expect(401);
  assert.equal(r.body.error.code, 'SESSION_INACTIVE');
  await request(app).post('/api/auth/activity').set(H).set(bearer(rr.body.accessToken)).expect(401); // cannot be revived
  const rf = await agent.post('/api/auth/refresh').set(H);
  assert.equal(rf.status, 401);
});

test('15b. closed-browser case: refresh cookie alone cannot bypass inactivity', async () => {
  const email = 'p16@test.com';
  await signup(email);
  const { agent, token } = await login(email);
  await Session.updateOne({ sessionId: jwt.decode(token).sid }, { lastActivityAt: new Date(Date.now() - 10 * 60_000) });
  const r = await agent.post('/api/auth/refresh').set(H).expect(401);
  assert.equal(r.body.error.code, 'SESSION_INACTIVE');
});
