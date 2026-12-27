// Shared fakes for feed tests. The fake socket mirrors the parts of socket.io's Socket that the feed uses.
export const ball = (seq, extra = {}) => ({ seq, runs: 1, extras: 0, commentary: null, ...extra });

export class FakeSocket {
  constructor() {
    this.handlers = new Map();
    this.emitted = [];
    this.connected = true;
  }
  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(fn);
  }
  off(event, fn) {
    this.handlers.get(event)?.delete(fn);
  }
  emit(event, payload) {
    this.emitted.push({ event, payload });
  }
  fire(event, payload) {
    for (const fn of [...(this.handlers.get(event) ?? [])]) fn(payload);
  }
  listenerCount() {
    let n = 0;
    for (const set of this.handlers.values()) n += set.size;
    return n;
  }
  replayRequests() {
    return this.emitted.filter((e) => e.event === 'replay');
  }
}

// Deterministic timers: advance(ms) runs everything that becomes due, in time order.
export function fakeTimers() {
  let now = 0;
  let id = 0;
  const tasks = [];
  return {
    now: () => now,
    setTimeout(fn, ms) {
      const t = { id: ++id, at: now + ms, fn, done: false };
      tasks.push(t);
      return t;
    },
    clearTimeout(t) {
      if (t) t.done = true;
    },
    setInterval(fn, ms) {
      const t = { id: ++id, at: now + ms, every: ms, fn, done: false };
      tasks.push(t);
      return t;
    },
    clearInterval(t) {
      if (t) t.done = true;
    },
    advance(ms) {
      const target = now + ms;
      for (;;) {
        const due = tasks.filter((t) => !t.done && t.at <= target).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        now = due.at;
        if (due.every) due.at += due.every;
        else due.done = true;
        due.fn();
      }
      now = target;
    },
    pending: () => tasks.filter((t) => !t.done).length,
  };
}

// Fake REST client. `route(url, params)` returns the payload, or throws to simulate a failure.
export function fakeApi(route) {
  const calls = [];
  return {
    calls,
    async get(url, config = {}) {
      calls.push({ url, params: config.params ?? {} });
      return { data: await route(url, config.params ?? {}) };
    },
  };
}

export const flush = () => new Promise((r) => setTimeout(r, 0));
