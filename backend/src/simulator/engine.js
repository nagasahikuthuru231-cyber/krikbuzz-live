// Pure cricket rules. No I/O here, so every rule can be unit tested directly.
import { BALLS_PER_INNINGS, MAX_WICKETS, SQUADS } from './config.js';

const OUTCOMES = [
  { type: 'dot', weight: 30, runs: 0 },
  { type: 'single', weight: 26, runs: 1 },
  { type: 'two', weight: 6, runs: 2 },
  { type: 'three', weight: 1, runs: 3 },
  { type: 'four', weight: 9, runs: 4 },
  { type: 'six', weight: 5, runs: 6 },
  { type: 'wide', weight: 4, runs: 0, extraType: 'wide' },
  { type: 'no_ball', weight: 2, runs: 0, extraType: 'no_ball' },
  { type: 'wicket', weight: 5, runs: 0, wicket: true },
  { type: 'bye', weight: 1, runs: 1, extraType: 'bye' },
  { type: 'leg_bye', weight: 1, runs: 1, extraType: 'leg_bye' },
];
const WICKET_TYPES = ['bowled', 'caught', 'lbw', 'run out', 'stumped'];
const TOTAL_WEIGHT = OUTCOMES.reduce((sum, o) => sum + o.weight, 0);

export function pickOutcome(rng = Math.random) {
  let r = rng() * TOTAL_WEIGHT;
  const { weight, ...outcome } = OUTCOMES.find((o) => (r -= o.weight) < 0) ?? OUTCOMES[0];
  if (outcome.wicket) outcome.wicketType = WICKET_TYPES[Math.floor(rng() * WICKET_TYPES.length)];
  return outcome;
}

export const isLegal = (o) => o.extraType !== 'wide' && o.extraType !== 'no_ball';

// state: { score, wickets, legalBalls, target }  (innings-local values)
export function applyDelivery(state, outcome) {
  const legal = isLegal(outcome);
  let batRuns = outcome.runs;
  let extras = 0;
  if (outcome.extraType === 'wide') {
    batRuns = 0;
    extras = 1;
  } else if (outcome.extraType === 'no_ball') {
    extras = 1;
  } else if (outcome.extraType === 'bye' || outcome.extraType === 'leg_bye') {
    batRuns = 0;
    extras = outcome.runs;
  }

  const scoreAfter = state.score + batRuns + extras;
  const wicketsAfter = state.wickets + (outcome.wicket ? 1 : 0);
  const legalBallsAfter = state.legalBalls + (legal ? 1 : 0);
  const inningsOver =
    wicketsAfter >= MAX_WICKETS ||
    legalBallsAfter >= BALLS_PER_INNINGS ||
    (state.target != null && scoreAfter >= state.target);

  return {
    row: {
      runs: batRuns,
      extras,
      extraType: outcome.extraType ?? null,
      legal,
      wicket: Boolean(outcome.wicket),
      wicketType: outcome.wicketType ?? null,
      scoreAfter,
      wicketsAfter,
      legalBallsAfter,
    },
    overNumber: Math.floor(state.legalBalls / 6) + 1,
    ballNumber: (state.legalBalls % 6) + 1,
    overComplete: legal && legalBallsAfter % 6 === 0,
    inningsOver,
  };
}

export const formatOvers = (legalBalls) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

// Runs per over: total runs / (legal balls / 6). Zero balls returns 0 without dividing.
export function runRate(runs, legalBalls) {
  if (!legalBalls) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

// Restores innings-local state from the last persisted ball. Survives restarts.
export function inningsState(match, lastBall) {
  if (!lastBall || lastBall.innings !== match.currentInnings) {
    return { score: 0, wickets: 0, legalBalls: 0 };
  }
  return {
    score: lastBall.scoreAfter,
    wickets: lastBall.wicketsAfter,
    legalBalls: lastBall.legalBallsAfter,
  };
}

// Odd innings: teamA bats. Even innings: teamB bats (chasing).
export const battingTeamFor = (match, innings) => (innings % 2 === 1 ? match.teamA : match.teamB);
export const bowlingTeamFor = (match, innings) => (innings % 2 === 1 ? match.teamB : match.teamA);
export const squadFor = (team) => SQUADS[team] ?? [];

export function currentPlayers(battingSquad, bowlingSquad, wickets, legalBalls) {
  return {
    batter: battingSquad[wickets % battingSquad.length],
    bowler: bowlingSquad[Math.floor(legalBalls / 6) % Math.min(5, bowlingSquad.length)],
  };
}
