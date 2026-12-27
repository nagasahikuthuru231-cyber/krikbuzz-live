// Replay execution for one socket. Dependencies are injected so the logic runs against Prisma in
// production and against in-memory fixtures in tests.
import { planReplay, REPLAY_WINDOW } from './replayPlanner.js';
import { toBallDto, toMatchStateDto } from './ballDto.js';

export const REPLAY_PAGE_SIZE = 100;
export const REPLAY_TIMEOUT_MS = 5000;
export const REPLAY_COOLDOWN_MS = 500;

export class ReplayError extends Error {
  constructor(code, message, retryable = true) {
    super(message);
    this.code = code;
    this.retryable = retryable;
  }
}

// Rejects if the promise does not settle within ms. The underlying query may still finish, but
// the replay stops waiting for it and reports a timeout.
function withTimeout(promise, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new ReplayError('REPLAY_TIMEOUT', 'Replay timed out, please reconnect')), Math.max(ms, 0));
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

// Sends the deliveries a socket is missing, then a completion marker and a match snapshot.
export async function runReplay(socket, { matchId, since }, deps, options = {}) {
  const timeoutMs = options.timeoutMs ?? REPLAY_TIMEOUT_MS;
  const pageSize = options.pageSize ?? REPLAY_PAGE_SIZE;
  const window = options.window ?? REPLAY_WINDOW;
  const now = options.now ?? Date.now;
  const deadline = now() + timeoutMs;
  const remaining = () => {
    const left = deadline - now();
    if (left <= 0) throw new ReplayError('REPLAY_TIMEOUT', 'Replay timed out, please reconnect');
    return left;
  };

  const match = await withTimeout(deps.findMatch(matchId), remaining());
  if (!match) {
    socket.emit('error_event', { code: 'UNKNOWN_MATCH', retryable: false, message: 'Unknown match' });
    return;
  }
  // Join before reading the head of the log: anything committed after this point arrives live,
  // anything committed before it is covered by the replay below. Clients deduplicate by seq.
  socket.join(deps.roomOf(matchId));

  const last = await withTimeout(deps.findLastBall(matchId), remaining());
  const latestSeq = last?.seq ?? 0;
  const plan = planReplay({ since, latestSeq, window });

  if (plan.kind === 'resync') {
    socket.emit('resync_required', { matchId, latestSeq });
    return;
  }
  if (plan.gap) socket.emit('replay_gap', { matchId, from: plan.gap.from, to: plan.gap.to });

  let cursor = plan.from;
  while (cursor < plan.to) {
    if (socket.connected === false) return; // client left: stop spending database time on it
    const page = await withTimeout(deps.findBallsBetween(matchId, cursor, plan.to, pageSize), remaining());
    for (const ball of page) socket.emit('ball', toBallDto(ball));
    if (page.length === 0) break;
    cursor = page[page.length - 1].seq;
    if (page.length < pageSize) break;
  }

  socket.emit('replay_done', { matchId, lastSeq: plan.to, from: plan.from, truncated: Boolean(plan.gap) });
  const current = await withTimeout(deps.findMatch(matchId), remaining()).catch(() => match);
  socket.emit('match_state', toMatchStateDto(current ?? match));
}

// Serialises and throttles replay requests per socket:
// - at most one replay runs at a time;
// - a replay may start at most once per cooldown, so a client that floods `replay` cannot drive one
//   database scan per request;
// - requests that arrive while waiting collapse into one follow-up from the lowest requested seq.
export function createReplayCoordinator(deps, options = {}) {
  const cooldownMs = options.cooldownMs ?? REPLAY_COOLDOWN_MS;
  const now = options.now ?? Date.now;
  const states = new WeakMap();

  function emitFailure(socket, err) {
    if (err instanceof ReplayError) {
      socket.emit('error_event', { code: err.code, retryable: err.retryable, message: err.message });
      return;
    }
    console.error('[realtime] replay failed:', err?.message);
    socket.emit('error_event', { code: 'REPLAY_FAILED', retryable: true, message: 'Replay failed, please reconnect' });
  }

  function drive(socket, matchId, st) {
    if (st.running || st.queued === null || st.timer) return;
    const wait = st.lastStart + cooldownMs - now();
    if (wait > 0) {
      st.timer = setTimeout(() => {
        st.timer = null;
        drive(socket, matchId, st);
      }, wait);
      st.timer.unref?.();
      return;
    }
    const since = st.queued;
    st.queued = null;
    st.running = true;
    st.lastStart = now();
    runReplay(socket, { matchId, since }, deps, options)
      .catch((err) => emitFailure(socket, err))
      .finally(() => {
        st.running = false;
        drive(socket, matchId, st);
      });
  }

  function request(socket, matchId, since) {
    if (socket.connected === false) return;
    let st = states.get(socket);
    if (!st) {
      st = { running: false, queued: null, lastStart: -Infinity, timer: null };
      states.set(socket, st);
    }
    st.queued = st.queued === null ? since : Math.min(st.queued, since);
    drive(socket, matchId, st);
  }

  return { request };
}
