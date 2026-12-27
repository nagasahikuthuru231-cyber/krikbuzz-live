// Connects a socket to a feedSync state machine and performs the actions it returns. No React here:
// the hook owns rendering, and this module owns the protocol wiring, so it can be tested with a fake socket.
const MAX_CHAT_PAGES = 20;

const defaultTimers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (t) => clearTimeout(t),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (t) => clearInterval(t),
};

const byCreatedAt = (a, b) => {
  const ta = String(a.createdAt);
  const tb = String(b.createdAt);
  if (ta !== tb) return ta < tb ? -1 : 1;
  return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
};

export function attachFeed({
  socket,
  matchId,
  sync,
  api,
  onChange = () => {},
  onStatus = () => {},
  onScoreboard = () => {},
  onMatchState = () => {},
  onChat = () => {},
  onError = (err) => console.warn('[feed]', err?.message ?? err),
  timers = defaultTimers,
}) {
  const chat = [];
  const pendingTimers = new Set();
  let connectedBefore = false;
  let detached = false;

  function mergeChat(messages) {
    const seen = new Set(chat.map((m) => m.id));
    let added = false;
    for (const m of messages) {
      if (!m || seen.has(m.id)) continue;
      seen.add(m.id);
      chat.push(m);
      added = true;
    }
    if (added) chat.sort(byCreatedAt);
    onChat([...chat]);
  }

  // Pages forward from the newest message we hold, so a reconnect fetches only what was missed.
  async function syncChat() {
    for (let page = 0; page < MAX_CHAT_PAGES; page += 1) {
      const after = chat.length ? chat[chat.length - 1].id : undefined;
      const r = await api.get(`/matches/${matchId}/chat`, { params: after ? { after } : {} });
      mergeChat(r.data.messages ?? []);
      if (!r.data.hasMore) break;
    }
  }

  function loadScoreboard() {
    api
      .get(`/matches/${matchId}/scoreboard`)
      .then((r) => !detached && onScoreboard(r.data))
      .catch((err) => onError(err));
  }

  function restFallback() {
    api
      .get(`/matches/${matchId}/balls`, { params: { since: sync.getLastSeq() } })
      .then((r) => !detached && run(sync.onRestFallback(r.data.balls)))
      .catch(() => !detached && run(sync.onRestFailure()));
  }

  function perform(action) {
    switch (action.type) {
      case 'status':
        onStatus(action.value);
        break;
      case 'replay':
        // Never queue a replay while disconnected: socket.io would send it on reconnect, duplicating
        // the replay the server performs for the new connection.
        if (socket.connected) socket.emit('replay', { matchId, since: action.since });
        break;
      case 'retry': {
        const t = timers.setTimeout(() => {
          pendingTimers.delete(t);
          if (!detached) run(sync.retryNow());
        }, action.delayMs);
        pendingTimers.add(t);
        break;
      }
      case 'rest-fallback':
        restFallback();
        break;
      case 'resync-state':
        loadScoreboard();
        break;
      default:
        break;
    }
  }

  function run(actions) {
    for (const a of actions) perform(a);
    onChange(sync.snapshot());
  }

  const handlers = {
    connect: () => {
      const reconnect = connectedBefore;
      connectedBefore = true;
      run(sync.onSocketConnect());
      if (reconnect) syncChat().catch(onError);
    },
    disconnect: () => run(sync.onSocketDisconnect()),
    connect_error: () => run(sync.onConnectError()),
    ball: (b) => run(sync.onBall(b)),
    replay_done: (p) => run(sync.onReplayDone(p)),
    replay_gap: (p) => run(sync.onReplayGap(p)),
    resync_required: (p) => run(sync.onResyncRequired(p)),
    error_event: (p) => run(sync.onReplayError(p)),
    commentary: (c) => run(sync.onCommentary(c)),
    match_state: (s) => onMatchState(s),
    chat: (m) => mergeChat([m]),
  };
  for (const [event, fn] of Object.entries(handlers)) socket.on(event, fn);

  const watchdog = timers.setInterval(() => run(sync.checkWatchdog()), 1000);

  // Initial load: the server replays through the socket, so only the scoreboard and chat come over REST.
  loadScoreboard();
  syncChat().catch(onError);

  return function detach() {
    detached = true;
    for (const [event, fn] of Object.entries(handlers)) socket.off(event, fn);
    timers.clearInterval(watchdog);
    for (const t of pendingTimers) timers.clearTimeout(t);
    pendingTimers.clear();
  };
}
