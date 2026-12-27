import { describe, it, expect } from 'vitest';
import { createMatchSocket } from '../../src/services/socket.js';

function fakeIo() {
  const created = [];
  const ioFn = (url, opts) => {
    const listeners = {};
    const manager = {
      opts: { ...opts },
      on(event, fn) {
        (listeners[event] ??= []).push(fn);
      },
      emitReserved(event, ...args) {
        for (const fn of listeners[event] ?? []) fn(...args);
      },
    };
    const socket = { url, opts, io: manager };
    created.push(socket);
    return socket;
  };
  return { ioFn, created };
}

describe('createMatchSocket', () => {
  it('starts with the resume point in the handshake query', () => {
    const { ioFn, created } = fakeIo();
    createMatchSocket('demo', () => 42, { url: 'http://localhost:4000', ioFn });
    expect(created[0].opts.query).toEqual({ matchId: 'demo', since: 42 });
    expect(created[0].opts.path).toBe('/ws');
  });

  it('re-reads the resume point on every reconnect attempt', () => {
    const { ioFn, created } = fakeIo();
    let seq = 10;
    createMatchSocket('demo', () => seq, { url: 'http://x', ioFn });
    seq = 25;
    created[0].io.emitReserved('reconnect_attempt', 1);
    expect(created[0].io.opts.query).toEqual({ matchId: 'demo', since: 25 });
    seq = 31;
    created[0].io.emitReserved('reconnect_attempt', 2);
    expect(created[0].io.opts.query.since).toBe(31);
  });

  it('defaults to a resume point of zero when no getter is supplied', () => {
    const { ioFn, created } = fakeIo();
    createMatchSocket('demo', undefined, { url: 'http://x', ioFn });
    expect(created[0].opts.query.since).toBe(0);
  });
});
