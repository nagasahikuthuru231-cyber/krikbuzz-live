// Requires DATABASE_URL. Verifies ordering, replay after reconnect, and no duplicates.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import { io as connect } from 'socket.io-client';
import { initRealtime, broadcastBall } from '../../src/sockets/hub.js';
import { toBallDto } from '../../src/services/ballDto.js';
import * as matchRepo from '../../src/repositories/matchRepository.js';
import { advanceMatch } from '../../src/services/deliveryService.js';
import { prisma } from '../../src/config/prisma.js';

const hasDb = Boolean(process.env.DATABASE_URL);
const matchId = `rt-${Date.now().toString(36)}`;
let server;
let port;

// advanceMatch only writes the log; the simulator broadcasts the result, so tests do the same.
const deliver = async (outcome) => {
  const result = await advanceMatch(matchId, outcome);
  broadcastBall(toBallDto(result.ball));
  return result;
};

const collect = (socket, event, n) =>
  new Promise((resolve) => {
    const got = [];
    socket.on(event, (payload) => {
      got.push(payload);
      if (got.length === n) resolve(got);
    });
  });

describe.skipIf(!hasDb)('realtime', () => {
  beforeAll(async () => {
    await matchRepo.upsertMatch({ id: matchId, name: 'RT', teamA: 'Mumbai Mavericks', teamB: 'Chennai Chargers', status: 'live', currentInnings: 1 });
    server = http.createServer();
    initRealtime(server, null);
    await new Promise((r) => server.listen(0, r));
    port = server.address().port;
  });

  afterAll(async () => {
    server.close();
    await prisma.match.delete({ where: { id: matchId } }).catch(() => {});
    await prisma.$disconnect();
  });

  it('replays missed balls in order on connect, then streams live balls', async () => {
    for (let i = 0; i < 3; i++) await advanceMatch(matchId, { type: 'dot', runs: 0 });
    const client = connect(`http://localhost:${port}`, { path: '/ws', query: { matchId, since: 0 }, transports: ['websocket'] });
    const replayed = await collect(client, 'ball', 3);
    expect(replayed.map((b) => b.seq)).toEqual([1, 2, 3]);

    const live = collect(client, 'ball', 1);
    await deliver({ type: 'four', runs: 4 });
    const [b] = await live;
    expect(b.seq).toBe(4);
    expect(b.runs).toBe(4);
    client.disconnect();
  });

  it('a reconnecting client receives exactly the missed balls, with no duplicates', async () => {
    await advanceMatch(matchId, { type: 'dot', runs: 0 });
    await advanceMatch(matchId, { type: 'dot', runs: 0 });
    const client = connect(`http://localhost:${port}`, { path: '/ws', query: { matchId, since: 4 }, transports: ['websocket'] });
    const missed = await collect(client, 'ball', 2);
    expect(missed.map((b) => b.seq)).toEqual([5, 6]);
    await new Promise((r) => setTimeout(r, 200));
    client.disconnect();
  });

  it('fifty simultaneous clients each receive the same live ball once', async () => {
    const clients = Array.from({ length: 50 }, () =>
      connect(`http://localhost:${port}`, { path: '/ws', query: { matchId, since: 0 }, transports: ['websocket'] }),
    );
    const readiness = clients.map((c) => collect(c, 'replay_done', 1));
    await Promise.all(readiness);
    const received = clients.map((c) => collect(c, 'ball', 1));
    await deliver({ type: 'six', runs: 6 });
    const results = await Promise.all(received);
    expect(results.every((r) => r[0].seq === results[0][0].seq)).toBe(true);
    clients.forEach((c) => c.disconnect());
  }, 30000);
});
