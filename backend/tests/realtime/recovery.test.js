// Realtime replay and recovery over a real Socket.IO server and real clients. The repositories are
// replaced with an in-memory log, so this runs without Postgres or Redis.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import http from 'node:http';
import { io as connect } from 'socket.io-client';
import { initRealtime, broadcastBall } from '../../src/sockets/hub.js';
import { toBallDto } from '../../src/services/ballDto.js';

const MATCH = { id: 'demo', name: 'Mumbai Mavericks vs Chennai Chargers', teamA: 'Mumbai Mavericks', teamB: 'Chennai Chargers', status: 'live', currentInnings: 1, target: null };

const store = { log: [], pageDelayMs: 0, failReads: 0, hang: false, reads: 0 };

const mkBall = (seq) => ({
  id: `b${seq}`, matchId: 'demo', seq, innings: 1,
  overNumber: Math.floor((seq - 1) / 6) + 1, ballNumber: ((seq - 1) % 6) + 1,
  batter: 'Rohan Mehta', bowler: 'Arun Pillai', battingTeam: 'Mumbai Mavericks',
  runs: 1, extras: 0, extraType: null, legal: true, wicket: false, wicketType: null,
  scoreAfter: seq, wicketsAfter: 0, legalBallsAfter: seq, timestamp: new Date(0), commentary: null,
});

// The in-memory log. `append` only writes the log; callers broadcast explicitly, like the simulator does.
const append = (n) => {
  for (let i = 0; i < n; i += 1) store.log.push(mkBall(store.log.length + 1));
  return store.log.at(-1).seq;
};

const replayDeps = {
  findMatch: async (id) => (id === MATCH.id ? { ...MATCH } : null),
  findLastBall: async () => store.log.at(-1) ?? null,
  findBallsBetween: async (_id, since, upTo, take) => {
    store.reads += 1;
    if (store.pageDelayMs) await new Promise((r) => setTimeout(r, store.pageDelayMs));
    if (store.hang) return new Promise(() => {});
    if (store.failReads > 0) {
      store.failReads -= 1;
      throw new Error('simulated database failure');
    }
    return store.log.filter((b) => b.seq > since && b.seq <= upTo).slice(0, take);
  },
  roomOf: (id) => `match:${id}`,
};

let server;
let port;
const clients = [];

beforeAll(async () => {
  server = http.createServer();
  initRealtime(server, null, { replayDeps, replay: { cooldownMs: 150, timeoutMs: 300 } });
  await new Promise((r) => server.listen(0, r));
  port = server.address().port;
});

afterAll(async () => {
  for (const c of clients) c.disconnect();
  await new Promise((r) => server.close(r));
});

beforeEach(() => {
  for (const c of clients.splice(0)) c.disconnect();
  store.log = [];
  store.pageDelayMs = 0;
  store.failReads = 0;
  store.hang = false;
  store.reads = 0;
});

// Connects and records every event the server sends, in arrival order.
function open(since = 0, matchId = 'demo') {
  const socket = connect(`http://localhost:${port}`, {
    path: '/ws',
    query: { matchId, since },
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  const events = [];
  for (const name of ['ball', 'replay_done', 'replay_gap', 'resync_required', 'error_event', 'match_state']) {
    socket.on(name, (payload) => events.push({ name, payload }));
  }
  clients.push(socket);
  return { socket, events, sent: [] };
}

const waitFor = async (predicate, timeoutMs = 3000) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('timed out waiting for condition');
    await new Promise((r) => setTimeout(r, 5));
  }
};
const seqsOf = (events) => events.filter((e) => e.name === 'ball').map((e) => e.payload.seq);
const named = (events, name) => events.filter((e) => e.name === name).map((e) => e.payload);
const settle = () => new Promise((r) => setTimeout(r, 60));

describe('connection replay', () => {
  it('a fresh connection receives the whole short history once, with one completion and one snapshot', async () => {
    append(3);
    const c = open(0);
    await waitFor(() => named(c.events, 'replay_done').length === 1);
    await settle();
    expect(seqsOf(c.events)).toEqual([1, 2, 3]);
    expect(named(c.events, 'replay_done')).toHaveLength(1);
    expect(named(c.events, 'match_state')[0]).toMatchObject({ name: MATCH.name, status: 'live' });
  });

  it('a reconnect resumes exactly after its last applied seq', async () => {
    append(5);
    const c = open(3);
    await waitFor(() => named(c.events, 'replay_done').length === 1);
    await settle();
    expect(seqsOf(c.events)).toEqual([4, 5]);
  });

  it('a long history on connect is bounded to the latest window, with the gap reported', async () => {
    append(1000);
    const c = open(0);
    await waitFor(() => named(c.events, 'replay_done').length === 1);
    await settle();
    expect(named(c.events, 'replay_gap')).toEqual([{ matchId: 'demo', from: 0, to: 700 }]);
    expect(seqsOf(c.events)).toHaveLength(300);
    expect(seqsOf(c.events)[0]).toBe(701);
  });

  it('a client ahead of the server is told to resynchronise', async () => {
    append(3);
    const c = open(50);
    await waitFor(() => named(c.events, 'resync_required').length === 1);
    expect(named(c.events, 'resync_required')[0]).toEqual({ matchId: 'demo', latestSeq: 3 });
    expect(seqsOf(c.events)).toEqual([]);
  });
});

describe('duplicates and live delivery', () => {
  it('a live ball after the replay is delivered exactly once', async () => {
    append(2);
    const c = open(0);
    await waitFor(() => named(c.events, 'replay_done').length === 1);
    const seq = append(1);
    broadcastBall(toBallDto(store.log.at(-1)));
    await waitFor(() => seqsOf(c.events).includes(seq));
    await settle();
    expect(seqsOf(c.events)).toEqual([1, 2, 3]);
  });

  it('a ball committed while a replay is in progress still reaches the client, with no gap', async () => {
    append(3);
    store.pageDelayMs = 40; // keep the replay running while a live ball is committed and broadcast
    const c = open(0);
    await waitFor(() => store.reads >= 1);
    append(1);
    broadcastBall(toBallDto(store.log.at(-1)));
    await waitFor(() => named(c.events, 'replay_done').length === 1, 4000);
    await settle();
    const unique = [...new Set(seqsOf(c.events))].sort((a, b) => a - b);
    expect(unique).toEqual([1, 2, 3, 4]); // duplicates are allowed on the wire; the client deduplicates
  });

  it('fifty simultaneous clients each receive each live ball exactly once', async () => {
    append(5);
    const group = Array.from({ length: 50 }, () => open(0));
    await waitFor(() => group.every((g) => named(g.events, 'replay_done').length === 1), 8000);
    for (let i = 0; i < 5; i += 1) {
      append(1);
      broadcastBall(toBallDto(store.log.at(-1)));
    }
    await waitFor(() => group.every((g) => seqsOf(g.events).length === 10), 8000);
    await settle();
    for (const g of group) {
      expect(seqsOf(g.events)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    }
  });
});

describe('gap recovery requested by the client', () => {
  it('a client that missed deliveries recovers them with one replay request', async () => {
    append(3);
    const c = open(0);
    await waitFor(() => named(c.events, 'replay_done').length === 1);
    append(3); // committed without a broadcast: the socket missed them
    c.socket.emit('replay', { matchId: 'demo', since: 3 });
    await waitFor(() => named(c.events, 'replay_done').length === 2);
    await settle();
    expect(seqsOf(c.events)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('a flood of replay requests is coalesced; the server does not run one replay per request', async () => {
    append(20);
    const c = open(0);
    await waitFor(() => named(c.events, 'replay_done').length === 1);
    const before = store.reads;
    const doneBefore = named(c.events, 'replay_done').length;
    for (let i = 0; i < 25; i += 1) c.socket.emit('replay', { matchId: 'demo', since: 0 });
    await waitFor(() => named(c.events, 'replay_done').length > doneBefore, 2000);
    await settle();
    const runs = store.reads - before;
    expect(runs).toBeGreaterThanOrEqual(1);
    expect(runs).toBeLessThanOrEqual(2); // the flood collapses into one throttled follow-up
    expect(named(c.events, 'replay_done').length - doneBefore).toBe(runs);
  });

  it('a replay request for a different match is rejected and does not read the log', async () => {
    append(3);
    const c = open(0);
    await waitFor(() => named(c.events, 'replay_done').length === 1);
    const before = store.reads;
    c.socket.emit('replay', { matchId: 'other', since: 0 });
    await waitFor(() => named(c.events, 'error_event').some((e) => e.code === 'MATCH_MISMATCH'));
    expect(store.reads).toBe(before);
  });
});

describe('failures and timeouts', () => {
  it('a database failure is reported as retryable, and a later request succeeds', async () => {
    append(3);
    store.failReads = 1;
    const c = open(0);
    await waitFor(() => named(c.events, 'error_event').length === 1);
    expect(named(c.events, 'error_event')[0]).toMatchObject({ code: 'REPLAY_FAILED', retryable: true });
    expect(named(c.events, 'replay_done')).toHaveLength(0);
    c.socket.emit('replay', { matchId: 'demo', since: 0 });
    await waitFor(() => named(c.events, 'replay_done').length === 1);
    expect(seqsOf(c.events)).toEqual([1, 2, 3]);
  });

  it('a replay that stalls is ended by the server timeout and reported as retryable', async () => {
    append(3);
    store.hang = true;
    const c = open(0);
    await waitFor(() => named(c.events, 'error_event').length === 1, 4000);
    expect(named(c.events, 'error_event')[0]).toMatchObject({ code: 'REPLAY_TIMEOUT', retryable: true });
  });

  it('an unknown match is rejected as non-retryable', async () => {
    const c = open(0, 'no-such-match');
    await waitFor(() => named(c.events, 'error_event').length === 1);
    expect(named(c.events, 'error_event')[0]).toMatchObject({ code: 'UNKNOWN_MATCH', retryable: false });
  });
});
