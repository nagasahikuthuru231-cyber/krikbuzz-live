import * as matchRepo from '../repositories/matchRepository.js';
import { HttpError } from '../utils/httpError.js';
import { toBallDto } from './ballDto.js';
import { battingTeamFor, bowlingTeamFor, currentPlayers, squadFor, inningsState, formatOvers, runRate } from '../simulator/engine.js';
import { BALLS_PER_INNINGS } from '../simulator/config.js';

export async function listMatches() {
  const matches = await matchRepo.listMatches();
  return matches.map((m) => ({ id: m.id, name: m.name, teamA: m.teamA, teamB: m.teamB, status: m.status, currentInnings: m.currentInnings }));
}

export async function getMatchOrThrow(matchId) {
  const match = await matchRepo.findMatch(matchId);
  if (!match) throw new HttpError(404, 'Match not found');
  return match;
}

export async function getBallsSince(matchId, since) {
  await getMatchOrThrow(matchId);
  const rows = await matchRepo.findBallsSince(matchId, since, 2000);
  return rows.map((b) => toBallDto(b));
}

export async function getScoreboard(matchId) {
  const match = await getMatchOrThrow(matchId);
  const last = await matchRepo.findLastBall(matchId);
  const state = inningsState(match, last);
  const battingTeam = battingTeamFor(match, match.currentInnings);
  const bowlingTeam = bowlingTeamFor(match, match.currentInnings);
  const current = currentPlayers(squadFor(battingTeam), squadFor(bowlingTeam), state.wickets, state.legalBalls);
  const live = match.status === 'live';
  return {
    match: {
      id: match.id,
      name: match.name,
      teamA: match.teamA,
      teamB: match.teamB,
      status: match.status,
      currentInnings: match.currentInnings,
      target: live ? match.target : null,
    },
    innings: {
      number: match.currentInnings,
      battingTeam,
      bowlingTeam,
      runs: state.score,
      wickets: state.wickets,
      legalBalls: state.legalBalls,
      overs: formatOvers(state.legalBalls),
      runRate: runRate(state.score, state.legalBalls),
      ballsRemaining: BALLS_PER_INNINGS - state.legalBalls,
      requiredRuns: live && match.target != null ? Math.max(0, match.target - state.score) : null,
      currentBatter: current.batter,
      currentBowler: current.bowler,
    },
    lastSeq: last?.seq ?? 0,
  };
}

