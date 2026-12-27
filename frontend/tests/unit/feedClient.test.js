import { describe, it, expect } from 'vitest';
import { attachFeed } from '../../src/services/feedClient.js';
import { createFeedSync, MAX_RECOVERY_ATTEMPTS } from '../../src/services/feedSync.js';
import { ball, FakeSocket, fakeApi, fakeTimers, flush } from './helpers.js';

function setup({ chatRoute, scoreboard, balls } = {}) {
  const socket = new FakeSocket();
  const sync = createFeedSync({ now: () => timers.now() });
  const timers = fakeTimers();
  const snapshots = [];
  const chatUpdates = [];
  const scoreboards = [];
  const matchStates = [];
  const statuses = [];
  const api = fakeApi(async (url, params) => {
    if (url.endsWith('/chat')) return chatRoute ? chatRoute(params) : { messages: [], hasMore: false };
    if (url.endsWith('/scoreboard')) return scoreboard ?? { match: { name: 'Demo' }, innings: { runs: 0 } };
    if (url.endsWith('/balls')) return { balls: balls ?? [] };
    throw new Error(`unexpected ${url}`);
  });
  const detach = attachFeed({
    socket,
    matchId: 'demo',
    sync,
    api,
    timers,
    onChange: (s) => snapshots.push(s),
    onChat: (list) => chatUpdates.push(list),
    onScoreboard: (d) => scoreboards.push(d),
    onMatchState: (s) => matchStates.push(s),
    onStatus: (s) => statuses.push(s),
    onError: () => {},
  });
  return { socket, sync, timers, api, snapshots, chatUpdates, scoreboards, matchStates, statuses, detach };
}

describe('feedClient: connection and replay', () => {
  it('sends no client replay on connect; the server replays once per connection', async () => {
    const t = setup();
    t.socket.connected = true;
    t.socket.fire('connect');
    await flush();
    expect(t.socket.replayRequests()).toHaveLength(0);
    expect(t.statuses).toContain('live');
  });

  it('applies live balls and a server replay without duplicates', () => {
    const t = setup();
    t.socket.fire('connect');
    [1, 2, 3].forEach((s) => t.socket.fire('ball', ball(s)));
    // Replay from the server repeats balls 2 and 3 and then completes.
    [2, 3, 4].forEach((s) => t.socket.fire('ball', ball(s)));
    t.socket.fire('replay_done', { matchId: 'demo', lastSeq: 4 });
    expect(t.snapshots.at(-1).balls.map((b) => b.seq)).toEqual([1, 2, 3, 4]);
    expect(t.socket.replayRequests()).toHaveLength(0);
  });

  it('a gap produces exactly one replay request, from the last applied seq', () => {
    const t = setup();
    t.socket.fire('connect');
    [1, 2, 3, 4, 5].forEach((s) => t.socket.fire('ball', ball(s)));
    t.socket.fire('replay_done', { matchId: 'demo', lastSeq: 5 });
    [9, 10, 11].forEach((s) => t.socket.fire('ball', ball(s)));
    const requests = t.socket.replayRequests();
    expect(requests).toHaveLength(1);
    expect(requests[0].payload).toEqual({ matchId: 'demo', since: 5 });
  });

  it('does not queue a replay while disconnected (socket.io would duplicate it on reconnect)', () => {
    const t = setup();
    t.socket.connected = false;
    t.socket.fire('ball', ball(1));
    t.socket.fire('ball', ball(5));
    expect(t.socket.replayRequests()).toHaveLength(0);
  });

  it('retries a failed replay after the backoff delay, and not before', () => {
    const t = setup();
    t.socket.fire('connect');
    t.socket.fire('error_event', { code: 'REPLAY_FAILED', retryable: true, message: 'Replay failed' });
    t.timers.advance(499);
    expect(t.socket.replayRequests()).toHaveLength(0);
    t.timers.advance(1);
    expect(t.socket.replayRequests()).toHaveLength(1);
  });

  it('after repeated replay failures, recovers the feed over REST instead of freezing', async () => {
    const restBalls = [ball(5), ball(6)];
    const t = setup({ balls: restBalls });
    t.socket.fire('connect');
    [1, 2, 3].forEach((s) => t.socket.fire('ball', ball(s)));
    for (let i = 0; i < MAX_RECOVERY_ATTEMPTS + 1; i += 1) {
      t.socket.fire('error_event', { code: 'REPLAY_FAILED', retryable: true, message: 'x' });
      t.timers.advance(10000);
    }
    await flush();
    const rest = t.api.calls.find((c) => c.url.endsWith('/balls'));
    expect(rest.params).toEqual({ since: 3 });
    expect(t.snapshots.at(-1).balls.map((b) => b.seq)).toEqual([1, 2, 3, 5, 6]);
    expect(t.statuses).toContain('degraded');
  });

  it('a non-retryable error stops recovery and reports the feed as unavailable', () => {
    const t = setup();
    t.socket.fire('connect');
    t.socket.fire('error_event', { code: 'UNKNOWN_MATCH', retryable: false, message: 'Unknown match' });
    t.timers.advance(60000);
    expect(t.socket.replayRequests()).toHaveLength(0);
    expect(t.statuses.at(-1)).toBe('error');
  });

  it('forwards match_state snapshots to the match state handler', () => {
    const t = setup();
    t.socket.fire('match_state', { matchId: 'demo', status: 'break', currentInnings: 2, target: null });
    expect(t.matchStates).toEqual([{ matchId: 'demo', status: 'break', currentInnings: 2, target: null }]);
  });

  it('a reconnect after a server resync reloads the scoreboard', async () => {
    const t = setup();
    t.socket.fire('connect');
    [1, 2].forEach((s) => t.socket.fire('ball', ball(s)));
    t.socket.fire('replay_gap', { matchId: 'demo', from: 2, to: 40 });
    await flush();
    expect(t.api.calls.some((c) => c.url.endsWith('/scoreboard'))).toBe(true);
    expect(t.scoreboards).toHaveLength(2); // initial load plus the resync
  });

  it('detaching removes every listener and stops the watchdog', () => {
    const t = setup();
    t.socket.fire('connect');
    t.detach();
    expect(t.socket.listenerCount()).toBe(0);
    t.socket.fire('ball', ball(1)); // no listener: nothing happens
    expect(t.snapshots).toHaveLength(1); // only the connect update
    expect(t.timers.pending()).toBe(0);
  });
});

describe('feedClient: chat recovery', () => {
  const msg = (id, createdAt) => ({ id, createdAt, text: id, displayName: 'Fan' });

  it('on first load, fetches the latest messages without a cursor', async () => {
    const t = setup({ chatRoute: () => ({ messages: [msg('a', '2026-01-01T00:00:01Z')], hasMore: false }) });
    await flush();
    const chat = t.api.calls.filter((c) => c.url.endsWith('/chat'));
    expect(chat).toHaveLength(1);
    expect(chat[0].params).toEqual({});
    expect(t.chatUpdates.at(-1).map((m) => m.id)).toEqual(['a']);
  });

  it('on reconnect, fetches only messages after the newest one held, paging while hasMore', async () => {
    const pages = {
      initial: { messages: [msg('a', '2026-01-01T00:00:01Z')], hasMore: false },
      after_a: { messages: [msg('b', '2026-01-01T00:00:02Z'), msg('c', '2026-01-01T00:00:03Z')], hasMore: true },
      after_c: { messages: [msg('d', '2026-01-01T00:00:04Z')], hasMore: false },
    };
    let calls = 0;
    const t = setup({
      chatRoute: (params) => {
        calls += 1;
        if (!params.after) return pages.initial;
        return pages[`after_${params.after}`];
      },
    });
    await flush();
    t.socket.fire('connect'); // first connect: no chat resync
    t.socket.fire('disconnect');
    t.socket.fire('connect'); // reconnect: resync from 'a'
    await flush();
    await flush();
    const cursors = t.api.calls.filter((c) => c.url.endsWith('/chat')).map((c) => c.params.after ?? null);
    expect(cursors).toEqual([null, 'a', 'c']);
    expect(t.chatUpdates.at(-1).map((m) => m.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('merges live chat with fetched history without duplicates, in time order', async () => {
    const t = setup({ chatRoute: () => ({ messages: [msg('a', '2026-01-01T00:00:01Z')], hasMore: false }) });
    await flush();
    t.socket.fire('chat', msg('b', '2026-01-01T00:00:03Z'));
    t.socket.fire('chat', msg('c', '2026-01-01T00:00:02Z'));
    t.socket.fire('chat', msg('a', '2026-01-01T00:00:01Z'));
    expect(t.chatUpdates.at(-1).map((m) => m.id)).toEqual(['a', 'c', 'b']);
  });
});
