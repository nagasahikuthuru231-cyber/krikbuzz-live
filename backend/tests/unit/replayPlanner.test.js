import { describe, it, expect } from 'vitest';
import { planReplay, REPLAY_WINDOW } from '../../src/services/replayPlanner.js';

describe('planReplay', () => {
  it('a fresh client with an empty match replays nothing and has no gap', () => {
    expect(planReplay({ since: 0, latestSeq: 0 })).toEqual({ kind: 'replay', from: 0, to: 0, gap: null });
  });

  it('a client within the window receives everything after its seq and no gap', () => {
    expect(planReplay({ since: 10, latestSeq: 20 })).toEqual({ kind: 'replay', from: 10, to: 20, gap: null });
  });

  it('a client exactly one window behind still receives everything, with no gap', () => {
    expect(planReplay({ since: 0, latestSeq: REPLAY_WINDOW })).toEqual({ kind: 'replay', from: 0, to: REPLAY_WINDOW, gap: null });
  });

  it('a client far behind receives only the latest window and is told about the gap', () => {
    expect(planReplay({ since: 0, latestSeq: 1000 })).toEqual({
      kind: 'replay',
      from: 700,
      to: 1000,
      gap: { from: 0, to: 700 },
    });
  });

  it('a client that has seen the head receives nothing', () => {
    expect(planReplay({ since: 50, latestSeq: 50 })).toEqual({ kind: 'replay', from: 50, to: 50, gap: null });
  });

  it('a client ahead of the server must resynchronise', () => {
    expect(planReplay({ since: 50, latestSeq: 3 })).toEqual({ kind: 'resync', latestSeq: 3 });
  });

  it('honours a custom window', () => {
    expect(planReplay({ since: 0, latestSeq: 10, window: 4 })).toEqual({
      kind: 'replay',
      from: 6,
      to: 10,
      gap: { from: 0, to: 6 },
    });
  });
});
