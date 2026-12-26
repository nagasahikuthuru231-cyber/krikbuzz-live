import { describe, it, expect } from 'vitest';
import { RateLimiter } from '../../src/services/rateLimiter.js';

describe('RateLimiter (5 messages per 10 seconds)', () => {
  it('allows five hits then blocks, and recovers after the window', () => {
    let now = 0;
    const rl = new RateLimiter({ limit: 5, windowMs: 10_000, now: () => now });
    for (let i = 0; i < 5; i++) expect(rl.hit('u1')).toBe(true);
    expect(rl.hit('u1')).toBe(false);
    now = 10_001;
    expect(rl.hit('u1')).toBe(true);
  });

  it('tracks users independently', () => {
    const rl = new RateLimiter({ limit: 1, windowMs: 10_000 });
    expect(rl.hit('a')).toBe(true);
    expect(rl.hit('b')).toBe(true);
  });
});
