import { prisma } from '../config/prisma.js';
import * as matchRepo from '../repositories/matchRepository.js';
import * as predictionRepo from '../repositories/predictionRepository.js';
import { applyDelivery, inningsState, battingTeamFor, bowlingTeamFor, currentPlayers, squadFor } from '../simulator/engine.js';
import { bucketOf } from './predictionRules.js';

const TX_OPTIONS = { maxWait: 5000, timeout: 10000 };

// Writes one delivery plus any side effects (over settlement, innings end) atomically.
export async function advanceMatch(matchId, outcome) {
  return prisma.$transaction(async (tx) => {
    await matchRepo.lockMatchRow(tx, matchId);
    const match = await matchRepo.findMatch(matchId, tx);
    if (!match) throw new Error('Match not found');
    if (match.status !== 'live') throw new Error('Innings is on a break');

    const last = await matchRepo.findLastBall(matchId, tx);
    const state = inningsState(match, last);
    const battingTeam = battingTeamFor(match, match.currentInnings);
    const bowlingTeam = bowlingTeamFor(match, match.currentInnings);
    const who = currentPlayers(squadFor(battingTeam), squadFor(bowlingTeam), state.wickets, state.legalBalls);

    const r = applyDelivery({ ...state, target: match.target }, outcome);
    const ball = await matchRepo.createBall(
      {
        matchId,
        seq: (last?.seq ?? 0) + 1,
        innings: match.currentInnings,
        overNumber: r.overNumber,
        ballNumber: r.ballNumber,
        batter: who.batter,
        bowler: who.bowler,
        battingTeam,
        ...r.row,
      },
      tx,
    );

    if (r.overComplete || r.inningsOver) {
      const total = await overTotal(tx, matchId, match.currentInnings, r.overNumber);
      await predictionRepo.settleOver(tx, matchId, match.currentInnings, r.overNumber, bucketOf(total));
    }
    if (r.inningsOver) {
      await predictionRepo.voidOverdueForInnings(tx, matchId, match.currentInnings, r.overNumber);
    }
    const updated = r.inningsOver ? await matchRepo.updateMatch(matchId, { status: 'break' }, tx) : match;
    return { ball, inningsEnded: r.inningsOver, match: updated };
  }, TX_OPTIONS);
}

export async function startNextInnings(matchId) {
  return prisma.$transaction(async (tx) => {
    await matchRepo.lockMatchRow(tx, matchId);
    const match = await matchRepo.findMatch(matchId, tx);
    if (match.status !== 'break') return match;
    const next = match.currentInnings + 1;
    let target = null;
    if (next % 2 === 0) {
      const last = await matchRepo.findLastBall(matchId, tx);
      target = (last?.scoreAfter ?? 0) + 1;
    }
    return matchRepo.updateMatch(matchId, { status: 'live', currentInnings: next, target }, tx);
  }, TX_OPTIONS);
}

export async function overTotal(tx, matchId, innings, overNumber) {
  const rows = await matchRepo.findOverBalls(matchId, innings, overNumber, tx);
  return rows.reduce((sum, b) => sum + b.runs + b.extras, 0);
}
