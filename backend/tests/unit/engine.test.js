import { describe, it, expect } from 'vitest';
import { applyDelivery, formatOvers, runRate, inningsState, currentPlayers, pickOutcome } from '../../src/simulator/engine.js';

const start = { score: 0, wickets: 0, legalBalls: 0, target: null };
const d = (o) => ({ runs: 0, ...o });

describe('applyDelivery', () => {
  it('a dot ball adds no runs and is legal', () => {
    const r = applyDelivery(start, d({ type: 'dot' }));
    expect(r.row.scoreAfter).toBe(0);
    expect(r.row.legal).toBe(true);
    expect(r.row.legalBallsAfter).toBe(1);
  });

  it('fours and sixes add runs off the bat', () => {
    expect(applyDelivery(start, d({ runs: 4 })).row.scoreAfter).toBe(4);
    const six = applyDelivery(start, d({ runs: 6 }));
    expect(six.row.scoreAfter).toBe(6);
    expect(six.row.runs).toBe(6);
  });

  it('a wide adds one extra, is not legal, and is not a batter run', () => {
    const r = applyDelivery(start, d({ extraType: 'wide' }));
    expect(r.row.extras).toBe(1);
    expect(r.row.runs).toBe(0);
    expect(r.row.legal).toBe(false);
    expect(r.row.legalBallsAfter).toBe(0);
    expect(r.row.scoreAfter).toBe(1);
  });

  it('a no-ball adds one extra and is not legal', () => {
    const r = applyDelivery(start, d({ extraType: 'no_ball' }));
    expect(r.row.extras).toBe(1);
    expect(r.row.legal).toBe(false);
    expect(r.row.legalBallsAfter).toBe(0);
  });

  it('byes count toward the team but not the batter, and are legal', () => {
    const r = applyDelivery(start, d({ runs: 2, extraType: 'bye' }));
    expect(r.row.runs).toBe(0);
    expect(r.row.extras).toBe(2);
    expect(r.row.scoreAfter).toBe(2);
    expect(r.row.legal).toBe(true);
  });

  it('leg byes behave like byes', () => {
    const r = applyDelivery(start, d({ runs: 1, extraType: 'leg_bye' }));
    expect(r.row.runs).toBe(0);
    expect(r.row.extras).toBe(1);
    expect(r.row.legal).toBe(true);
  });

  it('a wicket increments wickets and the innings ends at ten', () => {
    const r = applyDelivery({ ...start, wickets: 9 }, d({ wicket: true, wicketType: 'bowled' }));
    expect(r.row.wicket).toBe(true);
    expect(r.row.wicketType).toBe('bowled');
    expect(r.row.wicketsAfter).toBe(10);
    expect(r.inningsOver).toBe(true);
  });

  it('an over completes only on the sixth legal ball', () => {
    expect(applyDelivery({ ...start, legalBalls: 5 }, d({ runs: 1 })).overComplete).toBe(true);
    expect(applyDelivery({ ...start, legalBalls: 4 }, d({ runs: 1 })).overComplete).toBe(false);
    expect(applyDelivery({ ...start, legalBalls: 5 }, d({ extraType: 'wide' })).overComplete).toBe(false);
  });

  it('assigns over and ball numbers from legal balls only', () => {
    const r = applyDelivery({ ...start, legalBalls: 6 }, d({ runs: 1 }));
    expect(r.overNumber).toBe(2);
    expect(r.ballNumber).toBe(1);
  });

  it('a chase ends the innings once the target is reached', () => {
    const r = applyDelivery({ ...start, score: 95, target: 96 }, d({ runs: 1 }));
    expect(r.row.scoreAfter).toBe(96);
    expect(r.inningsOver).toBe(true);
  });
});

describe('overs and run rate', () => {
  it('formats overs in standard notation', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(64)).toBe('10.4');
    expect(formatOvers(120)).toBe('20.0');
  });

  it('computes run rate and handles zero balls without dividing', () => {
    expect(runRate(0, 0)).toBe(0);
    expect(runRate(12, 12)).toBe(6);
    expect(runRate(10, 9)).toBe(6.67);
  });
});

describe('state restoration and players', () => {
  const match = { currentInnings: 1 };
  it('restores innings state from the last persisted ball', () => {
    const last = { innings: 1, scoreAfter: 42, wicketsAfter: 2, legalBallsAfter: 30 };
    expect(inningsState(match, last)).toEqual({ score: 42, wickets: 2, legalBalls: 30 });
  });

  it('starts a new innings at zero even though old balls exist', () => {
    const last = { innings: 1, scoreAfter: 150, wicketsAfter: 10, legalBallsAfter: 120 };
    expect(inningsState({ currentInnings: 2 }, last)).toEqual({ score: 0, wickets: 0, legalBalls: 0 });
  });

  it('picks batter and bowler deterministically from state', () => {
    const bat = ['a', 'b', 'c'];
    const bowl = ['x', 'y', 'z', 'w', 'v', 'u'];
    expect(currentPlayers(bat, bowl, 1, 13)).toEqual({ batter: 'b', bowler: 'z' });
  });

  it('the simulator generates only known outcome types', () => {
    const seen = new Set();
    for (let i = 0; i < 2000; i++) seen.add(pickOutcome().type);
    expect(seen.has('dot')).toBe(true);
    expect(seen.has('wicket')).toBe(true);
    expect(seen.has('wide')).toBe(true);
  });
});
