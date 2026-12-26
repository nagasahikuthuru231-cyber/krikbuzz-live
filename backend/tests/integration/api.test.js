// Requires DATABASE_URL (migrated Postgres). Skipped automatically otherwise.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { bootstrap } from '../../src/bootstrap.js';
import { prisma } from '../../src/config/prisma.js';
import * as matchRepo from '../../src/repositories/matchRepository.js';
import { advanceMatch } from '../../src/services/deliveryService.js';

const hasDb = Boolean(process.env.DATABASE_URL);
const suffix = Date.now().toString(36);
const app = createApp();
const adminEmail = (process.env.ADMIN_EMAIL || 'admin@krikbuzz.local').toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@12345';
const matchId = `test-${suffix}`;
const dot = { type: 'dot', runs: 0 };
const four = { type: 'four', runs: 4 };

describe.skipIf(!hasDb)('API integration', () => {
  let fanToken;
  let adminToken;

  beforeAll(async () => {
    await bootstrap();
    await matchRepo.upsertMatch({ id: matchId, name: 'Test', teamA: 'Mumbai Mavericks', teamB: 'Chennai Chargers', status: 'live', currentInnings: 1 });
  });

  afterAll(async () => {
    await prisma.match.delete({ where: { id: matchId } }).catch(() => {});
    await prisma.$disconnect();
  });

  it('health endpoint returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('signup creates a fan, rejects duplicates, and ignores a client-supplied role', async () => {
    const email = `fan-${suffix}@example.com`;
    const ok = await request(app).post('/api/auth/signup').send({ email, password: 'securePassword123', name: 'Cricket Fan', role: 'admin' });
    expect(ok.status).toBe(201);
    expect(ok.body.user.role).toBe('fan');
    fanToken = ok.body.token;
    const dup = await request(app).post('/api/auth/signup').send({ email, password: 'securePassword123', name: 'Again' });
    expect(dup.status).toBe(409);
  });

  it('login succeeds with correct credentials and fails with wrong ones', async () => {
    const email = `login-${suffix}@example.com`;
    await request(app).post('/api/auth/signup').send({ email, password: 'securePassword123', name: 'L' });
    expect((await request(app).post('/api/auth/login').send({ email, password: 'securePassword123' })).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email, password: 'wrongpassword' })).status).toBe(401);
  });

  it('fans cannot reach admin endpoints; admins can', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: adminEmail, password: adminPassword });
    adminToken = login.body.token;
    expect((await request(app).get('/api/admin/status').set('Authorization', `Bearer ${fanToken}`)).status).toBe(403);
    expect((await request(app).get('/api/admin/status').set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
  });

  it('balls endpoint returns ascending sequence after a cursor', async () => {
    await advanceMatch(matchId, dot);
    await advanceMatch(matchId, four);
    await advanceMatch(matchId, dot);
    const res = await request(app).get(`/api/matches/${matchId}/balls?since=1`);
    expect(res.body.balls.map((b) => b.seq)).toEqual([2, 3]);
  });

  it('scoreboard reflects correct scoring', async () => {
    const res = await request(app).get(`/api/matches/${matchId}/scoreboard`);
    expect(res.body.innings.runs).toBe(4);
    expect(res.body.innings.legalBalls).toBe(3);
    expect(res.body.innings.overs).toBe('0.3');
  });

  it('prediction: create, reject duplicate, and reject after the over starts', async () => {
    const state = await request(app).get(`/api/matches/${matchId}/predictions/state`);
    const { innings, overNumber } = state.body;
    expect(overNumber).toBe(2);
    const first = await request(app).post(`/api/matches/${matchId}/predictions`).set('Authorization', `Bearer ${fanToken}`).send({ innings, over: overNumber, bucket: '6-10' });
    expect(first.status).toBe(201);
    const dup = await request(app).post(`/api/matches/${matchId}/predictions`).set('Authorization', `Bearer ${fanToken}`).send({ innings, over: overNumber, bucket: '0-5' });
    expect(dup.status).toBe(409);
    const stale = await request(app).post(`/api/matches/${matchId}/predictions`).set('Authorization', `Bearer ${fanToken}`).send({ innings, over: 1, bucket: '0-5' });
    expect(stale.status).toBe(409);
  });

  it('chat returns 422 for moderated content and 201 for clean content', async () => {
    const bad = await request(app).post(`/api/matches/${matchId}/chat`).set('Authorization', `Bearer ${fanToken}`).send({ text: 'I will kill you' });
    expect(bad.status).toBe(422);
    const ok = await request(app).post(`/api/matches/${matchId}/chat`).set('Authorization', `Bearer ${fanToken}`).send({ text: 'What a shot!' });
    expect(ok.status).toBe(201);
  });

  it('ask answers from stored data and refuses off-topic questions', async () => {
    const ok = await request(app).post(`/api/matches/${matchId}/ask`).send({ question: 'Who is the top scorer?' });
    expect(ok.body.answer).toMatch(/top scorer/);
    const off = await request(app).post(`/api/matches/${matchId}/ask`).send({ question: 'What is the capital of France?' });
    expect(off.body.answer).toMatch(/only answer questions about this match/);
  });
});
