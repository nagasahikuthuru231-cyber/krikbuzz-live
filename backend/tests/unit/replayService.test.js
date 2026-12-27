import { describe, it, expect } from 'vitest';
import { runReplay, createReplayCoordinator, ReplayError } from '../../src/services/replayService.js';

const MATCH = {
  id: 'demo',
  name: 'Mumbai Mavericks vs Chennai Chargers',
  teamA: 'Mumbai Mavericks',
  teamB: 'Chennai Chargers',
  status: 'live',
  currentInnings: 1,
  target: null,
};

const mkBall = (seq) => ({
  id: `b${seq}`,
  matchId: 'demo',
  seq,
  innings: 1,
  overNumber: Math.floor((seq - 1) / 6) + 1,
  ballNumber: ((seq - 1) % 6) + 1,
  batter: 'Rohan Mehta',
  bowler: 'Arun Pillai',
  battingTeam: 'Mumbai Mavericks',
  runs: 1,
  extras: 0,
  extraType: null,
  legal: true,
  wicket: false,
  wicketType: null,
  scoreAfter: seq,
  wicketsAfter: 0,
  legalBallsAfter: seq,
  timestamp: new Date(0),
  commentary: null,
});

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

function fakeSocket({ connected = true } = {}) {
  const events = [];
  const rooms = [];
  return {
    connected,
    events,
    rooms,
    join(room) {
      rooms.push(room);
    },
    emit(name, payload) {
      events.push({ name, payload });
    },
    named(name) {
      return events.filter((e) => e.name === name).map((e) => e.payload);
    },
    ballSeqs() {
      return this.named('ball').map((b) => b.seq);
    },
  };
}

function memoryDeps(balls = [], extra = {}) {
  const calls = { pages: [], order: [] };
  const deps = {
    balls,
    calls,
    async findMatch(id) {
      calls.order.push('findMatch');
      return id === MATCH.id ? { ...MATCH } : null;
    },
    async findLastBall() {
      calls.order.push('findLastBall');
      return deps.balls.at(-1) ?? null;
    },
    async findBallsBetween(_id, since, upTo, take) {
      calls.pages.push({ since, upTo, take });
      return deps.balls.filter((b) => b.seq > since && b.seq <= upTo).slice(0, take);
    },
    roomOf: (id) => `match:${id}`,
    ...extra,
  };
  return deps;
}

const quick = { cooldownMs: 0 };

describe('runReplay: contents of a replay', () => {
  it('sends only the deliveries after since, then completion, then a match snapshot', async () => {
    const socket = fakeSocket();
    const deps = memoryDeps(range(1, 5).map(mkBall));
    await runReplay(socket, { matchId: 'demo', since: 2 }, deps);
    expect(socket.ballSeqs()).toEqual([3, 4, 5]);
    expect(socket.named('replay_done')).toEqual([{ matchId: 'demo', lastSeq: 5, from: 2, truncated: false }]);
    const snapshot = socket.named('match_state');
    expect(snapshot).toHaveLength(1);
    expect(snapshot[0]).toMatchObject({ matchId: 'demo', name: MATCH.name, status: 'live', currentInnings: 1 });
    expect(socket.events.at(-1).name).toBe('match_state');
  });

  it('joins the match room before reading the head of the log', async () => {
    const socket = fakeSocket();
    const deps = memoryDeps([mkBall(1)]);
    await runReplay(socket, { matchId: 'demo', since: 0 }, deps);
    expect(socket.rooms).toEqual(['match:demo']);
    expect(deps.calls.order.indexOf('findMatch')).toBeLessThan(deps.calls.order.indexOf('findLastBall'));
  });

  it('pages through the window and delivers each ball exactly once and in order', async () => {
    const socket = fakeSocket();
    const deps = memoryDeps(range(1, 250).map(mkBall));
    await runReplay(socket, { matchId: 'demo', since: 0 }, deps, { pageSize: 100, window: 300 });
    expect(socket.ballSeqs()).toEqual(range(1, 250));
    expect(deps.calls.pages.map((p) => p.since)).toEqual([0, 100, 200]);
  });

  it('on a long gap, sends only the latest window and reports the lost range', async () => {
    const socket = fakeSocket();
    const deps = memoryDeps(range(1, 1000).map(mkBall));
    await runReplay(socket, { matchId: 'demo', since: 0 }, deps);
    expect(socket.named('replay_gap')).toEqual([{ matchId: 'demo', from: 0, to: 700 }]);
    expect(socket.ballSeqs()).toEqual(range(701, 1000));
    expect(socket.named('replay_done')[0]).toMatchObject({ lastSeq: 1000, from: 700, truncated: true });
  });

  it('a client ahead of the server gets resync_required and no deliveries', async () => {
    const socket = fakeSocket();
    const deps = memoryDeps(range(1, 3).map(mkBall));
    await runReplay(socket, { matchId: 'demo', since: 50 }, deps);
    expect(socket.named('resync_required')).toEqual([{ matchId: 'demo', latestSeq: 3 }]);
    expect(socket.ballSeqs()).toEqual([]);
    expect(socket.named('replay_done')).toEqual([]);
  });

  it('an unknown match is reported as non-retryable and the socket is not joined', async () => {
    const socket = fakeSocket();
    await runReplay(socket, { matchId: 'nope', since: 0 }, memoryDeps());
    expect(socket.named('error_event')).toEqual([
      { code: 'UNKNOWN_MATCH', retryable: false, message: 'Unknown match' },
    ]);
    expect(socket.rooms).toEqual([]);
  });

  it('stops work as soon as the client disconnects mid-replay', async () => {
    const socket = fakeSocket();
    const deps = memoryDeps(range(1, 500).map(mkBall), {
      async findBallsBetween(id, since, upTo, take) {
        socket.connected = false;
        return range(1, 500).map(mkBall).filter((b) => b.seq > since && b.seq <= upTo).slice(0, take);
      },
    });
    await runReplay(socket, { matchId: 'demo', since: 0 }, deps, { pageSize: 100 });
    expect(socket.named('replay_done')).toEqual([]);
  });
});

describe('runReplay: failures and timeouts', () => {
  it('a timed-out query is reported as a retryable timeout', async () => {
    const socket = fakeSocket();
    const deps = memoryDeps(range(1, 3).map(mkBall), {
      findBallsBetween: () => new Promise(() => {}),
    });
    await expect(runReplay(socket, { matchId: 'demo', since: 0 }, deps, { timeoutMs: 20 })).rejects.toMatchObject({
      code: 'REPLAY_TIMEOUT',
      retryable: true,
    });
  });
});

describe('createReplayCoordinator', () => {
  it('reports a repository failure to the client as a retryable REPLAY_FAILED', async () => {
    const socket = fakeSocket();
    const deps = memoryDeps([mkBall(1)], {
      findBallsBetween: async () => {
        throw new Error('connection reset');
      },
    });
    const coordinator = createReplayCoordinator(deps, quick);
    coordinator.request(socket, 'demo', 0);
    await new Promise((r) => setTimeout(r, 10));
    expect(socket.named('error_event')).toEqual([
      { code: 'REPLAY_FAILED', retryable: true, message: 'Replay failed, please reconnect' },
    ]);
    expect(socket.named('replay_done')).toEqual([]);
  });

  it('reports a ReplayError with its own code and retryability', async () => {
    const socket = fakeSocket();
    const deps = memoryDeps([mkBall(1)], {
      findBallsBetween: async () => {
        throw new ReplayError('CUSTOM', 'custom failure', false);
      },
    });
    createReplayCoordinator(deps, quick).request(socket, 'demo', 0);
    await new Promise((r) => setTimeout(r, 10));
    expect(socket.named('error_event')[0]).toMatchObject({ code: 'CUSTOM', retryable: false });
  });

  it('runs one replay at a time and collapses requests made meanwhile into one follow-up', async () => {
    const socket = fakeSocket();
    let running = 0;
    let maxRunning = 0;
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    const deps = memoryDeps(range(1, 6).map(mkBall), {
      async findLastBall() {
        running += 1;
        maxRunning = Math.max(maxRunning, running);
        await gate;
        running -= 1;
        return range(1, 6).map(mkBall).at(-1);
      },
    });
    const coordinator = createReplayCoordinator(deps, quick);
    coordinator.request(socket, 'demo', 0);
    coordinator.request(socket, 'demo', 5);
    coordinator.request(socket, 'demo', 3);
    coordinator.request(socket, 'demo', 4);
    release();
    await new Promise((r) => setTimeout(r, 20));
    expect(maxRunning).toBe(1);
    expect(socket.named('replay_done')).toHaveLength(2);
    // The follow-up uses the lowest seq requested while the first replay was running.
    expect(deps.calls.pages.map((p) => p.since).slice(-1)).toEqual([3]);
  });

  it('throttles requests that arrive while the server is idle: starts are at least one cooldown apart', async () => {
    const socket = fakeSocket();
    const starts = [];
    const deps = memoryDeps([mkBall(1)], {
      async findLastBall() {
        starts.push(Date.now());
        return mkBall(1);
      },
    });
    const coordinator = createReplayCoordinator(deps, { cooldownMs: 60 });
    coordinator.request(socket, 'demo', 0);
    await new Promise((r) => setTimeout(r, 2));
    for (let i = 0; i < 10; i += 1) coordinator.request(socket, 'demo', 0);
    await new Promise((r) => setTimeout(r, 200));
    expect(starts.length).toBeGreaterThanOrEqual(2);
    expect(starts.length).toBeLessThanOrEqual(4);
    for (let i = 1; i < starts.length; i += 1) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(55);
  });

  it('ignores replay requests from a socket that has already disconnected', async () => {
    const socket = fakeSocket({ connected: false });
    const deps = memoryDeps([mkBall(1)]);
    createReplayCoordinator(deps, quick).request(socket, 'demo', 0);
    await new Promise((r) => setTimeout(r, 5));
    expect(deps.calls.order).toEqual([]);
    expect(socket.events).toEqual([]);
  });
});
