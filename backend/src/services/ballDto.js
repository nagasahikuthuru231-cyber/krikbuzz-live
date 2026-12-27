import { DEMO_MATCH } from '../simulator/config.js';
import { currentPlayers, formatOvers, squadFor } from '../simulator/engine.js';

// The single wire format for a delivery, used by live broadcasts and replays alike.
export function toBallDto(ball) {
  const battingTeam = ball.battingTeam;
  const bowlingTeam = battingTeam === DEMO_MATCH.teamA ? DEMO_MATCH.teamB : DEMO_MATCH.teamA;
  const next = currentPlayers(squadFor(battingTeam), squadFor(bowlingTeam), ball.wicketsAfter, ball.legalBallsAfter);
  return {
    type: 'ball',
    seq: ball.seq,
    matchId: ball.matchId,
    innings: ball.innings,
    over: ball.overNumber,
    ball: ball.ballNumber,
    batter: ball.batter,
    bowler: ball.bowler,
    battingTeam,
    runs: ball.runs,
    extras: ball.extras,
    extraType: ball.extraType,
    legal: ball.legal,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
    score: ball.scoreAfter,
    wickets: ball.wicketsAfter,
    legalBalls: ball.legalBallsAfter,
    overs: formatOvers(ball.legalBallsAfter),
    timestamp: ball.timestamp,
    commentary: ball.commentary?.text ?? null,
    nextBatter: next.batter,
    nextBowler: next.bowler,
  };
}

// Match-level snapshot sent after every replay and on innings changes. The target only applies
// while a match is live.
export function toMatchStateDto(m) {
  return {
    type: 'match_state',
    matchId: m.id,
    name: m.name,
    status: m.status,
    currentInnings: m.currentInnings,
    target: m.status === 'live' ? m.target : null,
    teamA: m.teamA,
    teamB: m.teamB,
  };
}
