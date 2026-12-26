import { describe, it, expect } from 'vitest';
import { parseIntent, answerFromFacts, OFF_TOPIC } from '../../src/ai/askIntent.js';

const facts = {
  innings: 1, battingTeam: 'Mumbai Mavericks', bowlingTeam: 'Chennai Chargers',
  score: 58, wickets: 2, overs: '7.2', runRate: '7.80', target: null, requiredRuns: null,
  ballsRemaining: 70, currentBatter: 'Rohan Mehta', currentBowler: 'Arun Pillai',
  currentBatterFours: 3, topScorer: { name: 'Rohan Mehta', runs: 27 },
  lastOverNumber: 7, lastOverRuns: 9,
};

describe('parseIntent', () => {
  it.each([
    ['Who is the top scorer?', 'top_scorer'],
    ['How many wickets have fallen?', 'wickets'],
    ['What is the current run rate?', 'run_rate'],
    ['Who is bowling?', 'bowler'],
    ['How many runs were scored in the last over?', 'last_over'],
    ['How many fours has the batter hit?', 'fours'],
    ['What is the current target?', 'target'],
    ['What is the highest partnership?', 'partnership'],
  ])('%s -> %s', (q, intent) => {
    expect(parseIntent(q)).toBe(intent);
  });

  it('treats unrelated questions as off-topic', () => {
    expect(parseIntent('What is the capital of France?')).toBe('off_topic');
  });
});

describe('answerFromFacts (grounded, no invented values)', () => {
  it('answers the top scorer from data', () => {
    expect(answerFromFacts('top_scorer', facts)).toBe('Rohan Mehta is the top scorer with 27 runs.');
  });
  it('answers wickets with correct grammar', () => {
    expect(answerFromFacts('wickets', facts)).toContain('2 wickets have fallen');
  });
  it('answers last over from the computed total', () => {
    expect(answerFromFacts('last_over', facts)).toContain('produced 9 runs');
  });
  it('states clearly when no target is set', () => {
    expect(answerFromFacts('target', facts)).toContain('first innings');
  });
  it('returns null for intents it cannot ground, so the caller can refuse', () => {
    expect(answerFromFacts('unknown', facts)).toBeNull();
  });
  it('exports a stable off-topic message', () => {
    expect(OFF_TOPIC).toMatch(/only answer questions about this match/);
  });
});
