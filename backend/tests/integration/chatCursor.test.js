// Requires DATABASE_URL (migrated Postgres). Skipped automatically otherwise.
// Covers the `after` cursor used to recover missed chat after a reconnect.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/prisma.js';
import * as matchRepo from '../../src/repositories/matchRepository.js';
import * as userRepo from '../../src/repositories/userRepository.js';
import * as chatRepo from '../../src/repositories/chatRepository.js';

const hasDb = Boolean(process.env.DATABASE_URL);
const suffix = Date.now().toString(36);
const matchId = `chat-${suffix}`;
const otherMatchId = `chat-other-${suffix}`;
const app = createApp();

describe.skipIf(!hasDb)('chat recovery cursor', () => {
  let userId;
  const ids = [];

  beforeAll(async () => {
    for (const id of [matchId, otherMatchId]) {
      await matchRepo.upsertMatch({ id, name: 'Chat', teamA: 'Mumbai Mavericks', teamB: 'Chennai Chargers', status: 'live', currentInnings: 1 });
    }
    const user = await userRepo.create({ email: `chat-${suffix}@example.com`, name: 'Chatter', passwordHash: 'x', role: 'fan' });
    userId = user.id;
  });

  afterAll(async () => {
    await prisma.match.deleteMany({ where: { id: { in: [matchId, otherMatchId] } } });
    await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    await prisma.$disconnect();
  });

  // Two messages can share a millisecond; the cursor must still not skip either of them.
  it('returns approved messages after the cursor, oldest first, without skipping equal timestamps', async () => {
    const createdAt = new Date('2026-06-01T10:00:00.000Z');
    const made = [];
    for (let i = 0; i < 3; i += 1) {
      const row = await prisma.chatMessage.create({ data: { userId, matchId, text: `m${i}`, createdAt } });
      made.push(row);
    }
    const cursor = made[0];
    const res = await request(app).get(`/api/matches/${matchId}/chat?after=${cursor.id}`);
    expect(res.status).toBe(200);
    expect(res.body.messages.map((m) => m.text)).toEqual(['m1', 'm2']);
    expect(res.body.reset).toBe(false);
    expect(res.body.hasMore).toBe(false);
  });

  it('excludes moderated messages from recovered history', async () => {
    const cursor = await prisma.chatMessage.create({ data: { userId, matchId, text: 'before' } });
    await prisma.chatMessage.create({ data: { userId, matchId, text: 'hidden', moderationStatus: 'blocked' } });
    await prisma.chatMessage.create({ data: { userId, matchId, text: 'visible' } });
    const res = await request(app).get(`/api/matches/${matchId}/chat?after=${cursor.id}`);
    expect(res.body.messages.map((m) => m.text)).toEqual(expect.arrayContaining(['visible']));
    expect(res.body.messages.map((m) => m.text)).not.toContain('hidden');
  });

  it('pages with hasMore when more than one page is missed', async () => {
    const cursor = await prisma.chatMessage.create({ data: { userId, matchId, text: 'page-start' } });
    await prisma.chatMessage.createMany({
      data: Array.from({ length: 105 }, (_, i) => ({ userId, matchId, text: `bulk${i}` })),
    });
    const first = await request(app).get(`/api/matches/${matchId}/chat?after=${cursor.id}`);
    expect(first.body.messages).toHaveLength(100);
    expect(first.body.hasMore).toBe(true);
    const next = await request(app).get(`/api/matches/${matchId}/chat?after=${first.body.messages.at(-1).id}`);
    expect(next.body.messages).toHaveLength(5);
    expect(next.body.hasMore).toBe(false);
  });

  it('an unknown cursor, or one from another match, asks the client to reset', async () => {
    const foreign = await prisma.chatMessage.create({ data: { userId, matchId: otherMatchId, text: 'elsewhere' } });
    for (const after of ['does-not-exist', foreign.id]) {
      const res = await request(app).get(`/api/matches/${matchId}/chat?after=${after}`);
      expect(res.status).toBe(200);
      expect(res.body.reset).toBe(true);
    }
  });

  it('without a cursor, returns the latest messages in the original shape', async () => {
    const res = await request(app).get(`/api/matches/${matchId}/chat`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.messages)).toBe(true);
    expect(res.body.messages.length).toBeLessThanOrEqual(50);
    expect(res.body).not.toHaveProperty('hasMore');
  });

  it('rejects an over-long cursor with a validation error', async () => {
    const res = await request(app).get(`/api/matches/${matchId}/chat?after=${'x'.repeat(65)}`);
    expect(res.status).toBe(400);
  });

  it('exposes the repository helper used for the cursor', async () => {
    expect(typeof chatRepo.approvedAfter).toBe('function');
  });
});
