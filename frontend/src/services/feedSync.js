// Pure client-side state machine for one match feed. No React and no socket here, so the recovery
// rules are unit tested directly. Each handler returns actions for the caller to perform:
//   { type: 'status', value }          update the connection status
//   { type: 'replay', since }          ask the server to replay after `since` (only when connected)
//   { type: 'retry', delayMs }         call retryNow() after the delay
//   { type: 'rest-fallback' }          fetch /balls?since=<lastSeq> and call onRestFallback()
//   { type: 'resync-state' }           refresh the scoreboard snapshot over REST
export const FEED_WINDOW = 300;
export const MAX_RECOVERY_ATTEMPTS = 5;
export const WATCHDOG_MS = 10000;
export const DEGRADED_RETRY_MS = 15000;
const NON_RETRYABLE = new Set(['UNKNOWN_MATCH', 'MATCH_MISMATCH']);

export const retryDelayMs = (attempt) => Math.min(500 * 2 ** Math.max(attempt - 1, 0), 8000);

export function createFeedSync({ window = FEED_WINDOW, watchdogMs = WATCHDOG_MS, now = () => Date.now() } = {}) {
  let lastSeq = 0;
  let balls = [];
  const pending = new Map(); // seq -> ball received ahead of a gap
  let awaiting = false; // a replay has been requested and has not completed
  let deadline = 0;
  let attempts = 0; // consecutive recovery attempts without progress
  let version = 0;
  let status = 'connecting';
  const stats = { applied: 0, duplicates: 0, gaps: 0, replays: 0, failures: 0 };

  const setStatus = (value) => {
    status = value;
    return { type: 'status', value };
  };
  const arm = () => {
    awaiting = true;
    deadline = now() + watchdogMs;
  };
  const replayAction = () => {
    stats.replays += 1;
    arm();
    return { type: 'replay', since: lastSeq };
  };

  function apply(ball) {
    lastSeq = ball.seq;
    balls.push(ball);
    if (balls.length > window) balls.splice(0, balls.length - window);
    version += 1;
    stats.applied += 1;
    attempts = 0; // progress resets the recovery budget
  }

  function drain() {
    let next;
    while ((next = pending.get(lastSeq + 1))) {
      pending.delete(next.seq);
      apply(next);
    }
    for (const seq of [...pending.keys()]) if (seq <= lastSeq) pending.delete(seq);
  }

  // Balls up to `to` will never be delivered to this client. Move the cursor past them. Balls already
  // held stay, since they are valid history; only the buffered balls the skip makes stale are dropped.
  function skipTo(to) {
    lastSeq = to;
    for (const seq of [...pending.keys()]) if (seq <= to) pending.delete(seq);
    version += 1;
  }

  function fallback() {
    awaiting = false;
    attempts = 0;
    return [setStatus('degraded'), { type: 'rest-fallback' }];
  }

  // One more replay for a gap, or degrade when the recovery budget is spent.
  function recover() {
    if (attempts >= MAX_RECOVERY_ATTEMPTS) return fallback();
    attempts += 1;
    return [replayAction()];
  }

  function onReplayError({ code, retryable } = {}) {
    awaiting = false;
    stats.failures += 1;
    if (retryable === false || NON_RETRYABLE.has(code)) return [setStatus('error')];
    attempts += 1;
    if (attempts > MAX_RECOVERY_ATTEMPTS) return fallback();
    return [setStatus('reconnecting'), { type: 'retry', delayMs: retryDelayMs(attempts) }];
  }

  return {
    onSocketConnect() {
      arm(); // the server replays once per connection; wait for replay_done
      return [setStatus('live')];
    },
    onSocketDisconnect() {
      awaiting = false;
      return [setStatus('reconnecting')];
    },
    onConnectError() {
      return [setStatus('reconnecting')];
    },

    onBall(ball) {
      if (!ball || !Number.isInteger(ball.seq)) return [];
      if (ball.seq <= lastSeq || pending.has(ball.seq)) {
        stats.duplicates += 1;
        return [];
      }
      if (ball.seq === lastSeq + 1) {
        apply(ball);
        drain();
        return [];
      }
      stats.gaps += 1;
      pending.set(ball.seq, ball);
      if (pending.size > window) pending.clear(); // the replay will bring these back
      if (awaiting) return []; // an in-flight replay covers the gap
      return recover();
    },

    onReplayDone() {
      awaiting = false;
      drain();
      if (pending.size > 0) return recover();
      return [setStatus('live')];
    },

    onReplayGap({ to } = {}) {
      if (!Number.isInteger(to) || to < lastSeq) return [];
      const hadState = lastSeq > 0;
      skipTo(to);
      drain();
      return hadState ? [{ type: 'resync-state' }] : [];
    },

    // The server is behind this client (for example, the database was reset). Start from scratch.
    onResyncRequired() {
      lastSeq = 0;
      balls = [];
      pending.clear();
      attempts = 0;
      version += 1;
      return [{ type: 'resync-state' }, replayAction()];
    },

    onReplayError,

    retryNow() {
      if (status === 'error' || awaiting) return [];
      return [replayAction()];
    },

    checkWatchdog() {
      if (awaiting && now() >= deadline) return onReplayError({ code: 'REPLAY_TIMEOUT', retryable: true });
      return [];
    },

    // REST catch-up. The REST response is authoritative for balls it contains; a hole in it is accepted.
    onRestFallback(restBalls = []) {
      awaiting = false;
      for (const b of restBalls) {
        if (!b || !Number.isInteger(b.seq) || b.seq <= lastSeq) continue;
        if (b.seq > lastSeq + 1) skipTo(b.seq - 1);
        apply(b);
      }
      drain();
      if (pending.size > 0) return recover();
      return [setStatus('live')];
    },

    onRestFailure() {
      return [setStatus('degraded'), { type: 'retry', delayMs: DEGRADED_RETRY_MS }];
    },

    onCommentary({ seq, text } = {}) {
      for (let i = balls.length - 1; i >= 0; i -= 1) {
        if (balls[i].seq === seq) {
          balls[i] = { ...balls[i], commentary: text };
          version += 1;
          break;
        }
      }
      return [];
    },

    snapshot() {
      return { balls: balls.slice(), lastSeq, version, status };
    },
    getLastSeq: () => lastSeq,
    getStatus: () => status,
    getStats: () => ({ ...stats }),
  };
}
