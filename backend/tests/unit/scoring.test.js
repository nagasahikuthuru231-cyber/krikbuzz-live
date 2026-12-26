import { describe, it, expect } from 'vitest';
import { bucketOf, scorePrediction, computeWindow } from '../../src/services/predictionRules.js';

describe('bucketOf', () => {
  it.each([
    [0, '0-5'], [5, '0-5'], [6, '6-10'], [10, '6-10'], [11, '11+'], [24, '11+'],
  ])('total %i falls in %s', (total, bucket) => {
    expect(bucketOf(total)).toBe(bucket);
  });
});

describe('scorePrediction', () => {
  it('awards 10 for the correct bucket', () => {
    expect(scorePrediction('6-10', '6-10')).toBe(10);
  });
  it('awards 3 for an adjacent bucket in either direction', () => {
    expect(scorePrediction('0-5', '6-10')).toBe(3);
    expect(scorePrediction('11+', '6-10')).toBe(3);
  });
  it('awards 0 for a non-adjacent bucket', () => {
    expect(scorePrediction('0-5', '11+')).toBe(0);
    expect(scorePrediction('11+', '0-5')).toBe(0);
  });
});

describe('computeWindow', () => {
  it('opens the first over before any ball is bowled', () => {
    expect(computeWindow({ currentInnings: 1, status: 'live', legalBalls: 0 })).toEqual({ innings: 1, overNumber: 1, state: 'open' });
  });
  it('locks the over in progress and opens the next one', () => {
    expect(computeWindow({ currentInnings: 1, status: 'live', legalBalls: 3 }).overNumber).toBe(2);
  });
  it('opens the next over exactly at an over boundary', () => {
    expect(computeWindow({ currentInnings: 1, status: 'live', legalBalls: 6 }).overNumber).toBe(2);
  });
  it('closes after the final over', () => {
    expect(computeWindow({ currentInnings: 1, status: 'live', legalBalls: 120 }).state).toBe('closed');
  });
  it('opens the next innings during a break', () => {
    expect(computeWindow({ currentInnings: 1, status: 'break', legalBalls: 120 })).toEqual({ innings: 2, overNumber: 1, state: 'open' });
  });
});
