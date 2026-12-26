import { describe, it, expect } from 'vitest';
import { generateCommentary, fallbackCommentary } from '../../src/ai/commentary.js';

const six = { batter: 'Karan Shah', bowler: 'Arun Pillai', runs: 6, extras: 0, extraType: null, wicket: false };
const disabled = { enabled: false, complete: async () => null };
const broken = { enabled: true, complete: async () => { throw new Error('down'); } };

describe('commentary fallback', () => {
  it('describes a six from delivery data only', () => {
    expect(fallbackCommentary(six)).toMatch(/six from Karan Shah/);
  });
  it('describes a wicket with its type', () => {
    expect(fallbackCommentary({ ...six, runs: 0, wicket: true, wicketType: 'lbw' })).toMatch(/\(lbw\)/);
  });
  it('is used when no provider is configured', async () => {
    expect(await generateCommentary(six, disabled)).toBe(fallbackCommentary(six));
  });
  it('is used when the provider throws, without blocking the caller', async () => {
    expect(await generateCommentary(six, broken)).toBe(fallbackCommentary(six));
  });
});
