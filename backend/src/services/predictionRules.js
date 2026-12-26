// Pure prediction rules: buckets, scoring, and when an over is open for predictions.
import { OVERS_PER_INNINGS } from '../simulator/config.js';

export const BUCKETS = ['0-5', '6-10', '11+'];

export function bucketOf(totalRuns) {
  if (totalRuns <= 5) return '0-5';
  if (totalRuns <= 10) return '6-10';
  return '11+';
}

// Correct bucket: 10 points. Adjacent bucket: 3 points. Otherwise 0.
export function scorePrediction(predicted, actual) {
  const distance = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  if (distance === 0) return 10;
  if (distance === 1) return 3;
  return 0;
}

// The open over is the first over that has not started yet. The over currently in
// progress is locked, so a fan can predict the over after it.
export function computeWindow({ currentInnings, status, legalBalls, maxOvers = OVERS_PER_INNINGS }) {
  if (status === 'break') {
    return { innings: currentInnings + 1, overNumber: 1, state: 'open' };
  }
  const overNumber = Math.ceil(legalBalls / 6) + 1;
  if (overNumber > maxOvers) {
    return { innings: currentInnings, overNumber: null, state: 'closed' };
  }
  return { innings: currentInnings, overNumber, state: 'open' };
}
