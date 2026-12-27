import { describe, it, expect } from 'vitest';
import { createFeedSync, FEED_WINDOW, MAX_RECOVERY_ATTEMPTS, WATCHDOG_MS, retryDelayMs } from '../../src/services/feedSync.js';
import { ball } from './helpers.js';

const seqs = (sync) => sync.snapshot().balls.map((b) => b.seq);
const kinds = (actions) => actions.map((a) => a.type);
const replays = (actions) => actions.filter((a) => a.type === 'replay');

describe('feedSync: ordering and dedupe', () => {
  it('applies contiguous balls in order and keeps only the latest window', () => {
    const sync = createFeedSync();
    for (let s = 1; s <= FEED_WINDOW + 50; s += 1) sync.onBall(ball(s));
    const snap = sync.snapshot();
    expect(snap.balls).toHaveLength(FEED_WINDOW);
    expect(snap.balls[0].seq).toBe(51);
    expect(snap.lastSeq).toBe(FEED_WINDOW + 50);
  });

  it('drops duplicate deliveries and counts them', () => {
    const sync = createFeedSync();
    sync.onBall(ball(1));
    sync.onBall(ball(2));
    expect(sync.onBall(ball(2))).toEqual([]);
    expect(sync.onBall(ball(1))).toEqual([]);
    expect(seqs(sync)).toEqual([1, 2]);
    expect(sync.getStats().duplicates).toBe(2);
  });

  it('does not render the same ball twice when a replay overlaps live delivery', () => {
    const sync = createFeedSync();
    sync.onSocketConnect();
    sync.onBall(ball(1));
    sync.onBall(ball(2));
    // Live ball 3 arrives, then the replay (which also contains 3) completes.
    sync.onBall(ball(3));
    sync.onBall(ball(3));
    sync.onReplayDone({ lastSeq: 3 });
    expect(seqs(sync)).toEqual([1, 2, 3]);
  });
});

describe('feedSync: gaps and replay', () => {
  it('buffers an ahead ball and requests one replay from the last applied seq', () => {
    const sync = createFeedSync();
    sync.onSocketConnect();
    sync.onReplayDone({ lastSeq: 5 });
    for (let s = 1; s <= 5; s += 1) sync.onBall(ball(s));
    const actions = sync.onBall(ball(9));
    expect(replays(actions)).toEqual([{ type: 'replay', since: 5 }]);
  });

  it('coalesces further out-of-order balls while a replay is in flight', () => {
    const sync = createFeedSync();
    for (let s = 1; s <= 5; s += 1) sync.onBall(ball(s));
    const first = replays(sync.onBall(ball(9)));
    const second = replays(sync.onBall(ball(10)));
    const third = replays(sync.onBall(ball(11)));
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(0);
    expect(third).toHaveLength(0);
  });

  it('fills the gap from the replay and drains buffered balls without another request', () => {
    const sync = createFeedSync();
    for (let s = 1; s <= 5; s += 1) sync.onBall(ball(s));
    sync.onBall(ball(9));
    sync.onBall(ball(10));
    for (let s = 6; s <= 8; s += 1) sync.onBall(ball(s));
    const done = sync.onReplayDone({ lastSeq: 10 });
    expect(seqs(sync)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(replays(done)).toHaveLength(0);
    expect(kinds(done)).toEqual(['status']);
    expect(sync.getStatus()).toBe('live');
  });

  it('retries a still-missing gap a bounded number of times, then falls back to REST', () => {
    const sync = createFeedSync();
    for (let s = 1; s <= 5; s += 1) sync.onBall(ball(s));
    const requested = [...replays(sync.onBall(ball(9)))];
    let fallback = null;
    for (let i = 0; i < MAX_RECOVERY_ATTEMPTS + 2 && !fallback; i += 1) {
      const actions = sync.onReplayDone({ lastSeq: 5 });
      requested.push(...replays(actions));
      fallback = actions.find((a) => a.type === 'rest-fallback') ?? null;
    }
    expect(requested).toHaveLength(MAX_RECOVERY_ATTEMPTS);
    expect(fallback).not.toBeNull();
    expect(sync.getStatus()).toBe('degraded');
  });

  it('a gap reported by the server skips the lost range and continues from its end', () => {
    const sync = createFeedSync();
    sync.onSocketConnect();
    sync.onBall(ball(1));
    sync.onBall(ball(2));
    const actions = sync.onReplayGap({ from: 2, to: 50 });
    expect(actions).toEqual([{ type: 'resync-state' }]);
    expect(sync.getLastSeq()).toBe(50);
    expect(seqs(sync)).toEqual([1, 2]); // held history is kept
    sync.onBall(ball(51));
    expect(seqs(sync)).toEqual([1, 2, 51]);
  });

  it('a gap on first connection (nothing held yet) does not trigger a state refetch', () => {
    const sync = createFeedSync();
    expect(sync.onReplayGap({ from: 0, to: 700 })).toEqual([]);
    expect(sync.getLastSeq()).toBe(700);
  });

  it('when the server is behind the client, resets and replays from zero', () => {
    const sync = createFeedSync();
    for (let s = 1; s <= 20; s += 1) sync.onBall(ball(s));
    const actions = sync.onResyncRequired({ latestSeq: 3 });
    expect(actions.map((a) => a.type)).toEqual(['resync-state', 'replay']);
    expect(actions.find((a) => a.type === 'replay').since).toBe(0);
    expect(sync.snapshot().balls).toEqual([]);
    expect(sync.getLastSeq()).toBe(0);
  });

  it('ignores a replay_gap that does not move the client forward', () => {
    const sync = createFeedSync();
    for (let s = 1; s <= 10; s += 1) sync.onBall(ball(s));
    expect(sync.onReplayGap({ from: 0, to: 4 })).toEqual([]);
    expect(seqs(sync)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});

describe('feedSync: failures, timeouts and recovery', () => {
  it('backs off exponentially on retryable errors, then falls back to REST', () => {
    const sync = createFeedSync();
    const delays = [];
    let last = [];
    for (let i = 0; i < MAX_RECOVERY_ATTEMPTS + 1; i += 1) {
      last = sync.onReplayError({ code: 'REPLAY_FAILED', retryable: true });
      const retry = last.find((a) => a.type === 'retry');
      if (retry) delays.push(retry.delayMs);
    }
    expect(delays).toEqual([500, 1000, 2000, 4000, 8000]);
    expect(kinds(last)).toEqual(['status', 'rest-fallback'].slice(0, kinds(last).length));
    expect(sync.getStatus()).toBe('degraded');
  });

  it('does not retry non-retryable errors and reports the feed as unavailable', () => {
    const sync = createFeedSync();
    const actions = sync.onReplayError({ code: 'UNKNOWN_MATCH', retryable: false, message: 'Unknown match' });
    expect(actions).toEqual([{ type: 'status', value: 'error' }]);
    expect(sync.retryNow()).toEqual([]);
  });

  it('progress resets the recovery budget', () => {
    const sync = createFeedSync();
    sync.onReplayError({ code: 'REPLAY_FAILED', retryable: true });
    sync.onReplayError({ code: 'REPLAY_FAILED', retryable: true });
    sync.retryNow();
    sync.onBall(ball(1));
    const after = sync.onReplayError({ code: 'REPLAY_FAILED', retryable: true });
    expect(after.find((a) => a.type === 'retry').delayMs).toBe(retryDelayMs(1));
  });

  it('a silent replay is caught by the watchdog and treated as a timeout', () => {
    let t = 0;
    const sync = createFeedSync({ now: () => t, watchdogMs: WATCHDOG_MS });
    sync.onSocketConnect();
    t = WATCHDOG_MS - 1;
    expect(sync.checkWatchdog()).toEqual([]);
    t = WATCHDOG_MS;
    const actions = sync.checkWatchdog();
    expect(actions.find((a) => a.type === 'retry')).toBeTruthy();
    expect(sync.getStatus()).toBe('reconnecting');
  });

  it('a disconnect cancels an in-flight replay; the next connection re-arms the watchdog', () => {
    let t = 0;
    const sync = createFeedSync({ now: () => t, watchdogMs: 100 });
    sync.onSocketConnect();
    sync.onSocketDisconnect();
    t = 1000;
    expect(sync.checkWatchdog()).toEqual([]);
    sync.onSocketConnect();
    t = 1100;
    expect(sync.checkWatchdog().find((a) => a.type === 'retry')).toBeTruthy();
  });

  it('REST fallback applies the balls it has and accepts a hole it cannot fill', () => {
    const sync = createFeedSync();
    for (let s = 1; s <= 5; s += 1) sync.onBall(ball(s));
    const actions = sync.onRestFallback([ball(6), ball(7), ball(10), ball(11)]);
    expect(actions).toEqual([{ type: 'status', value: 'live' }]);
    expect(seqs(sync)).toEqual([1, 2, 3, 4, 5, 6, 7, 10, 11]);
    expect(sync.getLastSeq()).toBe(11);
  });

  it('REST fallback keeps live balls that arrived beyond its snapshot', () => {
    const sync = createFeedSync();
    for (let s = 1; s <= 3; s += 1) sync.onBall(ball(s));
    sync.onBall(ball(6)); // buffered ahead of the gap
    sync.onRestFallback([ball(4), ball(5)]);
    expect(sync.getLastSeq()).toBe(6);
    expect(seqs(sync)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('a failed REST fallback degrades the feed and retries on a slower schedule', () => {
    const sync = createFeedSync();
    const actions = sync.onRestFailure();
    expect(actions).toEqual([
      { type: 'status', value: 'degraded' },
      { type: 'retry', delayMs: 15000 },
    ]);
  });

  it('retryNow requests a replay only when none is in flight', () => {
    const sync = createFeedSync();
    sync.onSocketConnect();
    expect(sync.retryNow()).toEqual([]);
    sync.onReplayDone({ lastSeq: 0 });
    expect(replays(sync.retryNow())).toHaveLength(1);
  });
});

describe('feedSync: commentary and snapshot', () => {
  it('attaches late commentary to a ball still in the window', () => {
    const sync = createFeedSync();
    sync.onBall(ball(1));
    sync.onBall(ball(2));
    const before = sync.snapshot().version;
    sync.onCommentary({ seq: 1, text: 'Huge six!' });
    const snap = sync.snapshot();
    expect(snap.balls[0].commentary).toBe('Huge six!');
    expect(snap.version).toBeGreaterThan(before);
  });

  it('ignores commentary for balls outside the window', () => {
    const sync = createFeedSync({ window: 2 });
    sync.onBall(ball(1));
    sync.onBall(ball(2));
    sync.onBall(ball(3));
    expect(sync.onCommentary({ seq: 1, text: 'late' })).toEqual([]);
    expect(sync.snapshot().balls.map((b) => b.commentary)).toEqual([null, null]);
  });
});
