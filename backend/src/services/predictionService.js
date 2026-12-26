import { prisma } from '../config/prisma.js';
import * as matchRepo from '../repositories/matchRepository.js';
import * as predictionRepo from '../repositories/predictionRepository.js';
import { HttpError } from '../utils/httpError.js';
import { inningsState } from '../simulator/engine.js';
import { BUCKETS, bucketOf, computeWindow } from './predictionRules.js';
import { getMatchOrThrow } from './matchService.js';

export async function getPredictionState(matchId, userId) {
  const match = await getMatchOrThrow(matchId);
  const last = await matchRepo.findLastBall(matchId);
  const state = inningsState(match, last);
  const win = computeWindow({ currentInnings: match.currentInnings, status: match.status, legalBalls: state.legalBalls });

  const mine = userId && win.overNumber
    ? await predictionRepo.findUserPrediction(userId, matchId, win.innings, win.overNumber)
    : null;

  let lastSettled = null;
  const completedOvers = Math.floor(state.legalBalls / 6);
  if (match.status === 'live' && completedOvers > 0) {
    const runs = await sumOver(matchId, match.currentInnings, completedOvers);
    const past = userId ? await predictionRepo.findUserPrediction(userId, matchId, match.currentInnings, completedOvers) : null;
    lastSettled = {
      innings: match.currentInnings,
      overNumber: completedOvers,
      total: runs,
      bucket: bucketOf(runs),
      userBucket: past?.bucket ?? null,
      userPoints: past?.scored ? past.points : null,
    };
  }

  const inProgressOver = state.legalBalls % 6 === 0 ? null : Math.ceil(state.legalBalls / 6);
  return {
    innings: win.innings,
    overNumber: win.overNumber,
    state: win.state,
    inProgressOver,
    lockMessage: inProgressOver
      ? `Over ${inProgressOver} is in progress. Predictions are locked for it.`
      : 'Predictions lock as soon as the first ball of the over is bowled.',
    bucketOptions: BUCKETS,
    userPrediction: mine ? { bucket: mine.bucket, points: mine.points, scored: mine.scored } : null,
    lastSettled,
  };
}

async function sumOver(matchId, innings, overNumber) {
  const rows = await matchRepo.findOverBalls(matchId, innings, overNumber);
  return rows.reduce((s, b) => s + b.runs + b.extras, 0);
}

export async function placePrediction({ matchId, userId, innings, over, bucket }) {
  return prisma.$transaction(async (tx) => {
    // Shares the row lock with ball writes, so the window cannot close between check and insert.
    await matchRepo.lockMatchRow(tx, matchId);
    const match = await matchRepo.findMatch(matchId, tx);
    if (!match) throw new HttpError(404, 'Match not found');

    const last = await matchRepo.findLastBall(matchId, tx);
    const state = inningsState(match, last);
    const win = computeWindow({ currentInnings: match.currentInnings, status: match.status, legalBalls: state.legalBalls });

    if (win.state !== 'open' || innings !== win.innings || over !== win.overNumber) {
      throw new HttpError(409, `Over ${over} of innings ${innings} is not open for predictions`, {
        openInnings: win.innings,
        openOver: win.overNumber,
      });
    }
    if (await matchRepo.overHasBalls(tx, matchId, innings, over)) {
      throw new HttpError(409, 'This over has started and predictions are locked');
    }
    const existing = await predictionRepo.findUserPrediction(userId, matchId, innings, over, tx);
    if (existing) throw new HttpError(409, 'You have already predicted this over');

    return tx.prediction.create({
      data: { userId, matchId, innings, overNumber: over, bucket },
      select: { id: true, innings: true, overNumber: true, bucket: true, points: true, scored: true },
    });
  });
}

export async function getLeaderboard(matchId, userId) {
  await getMatchOrThrow(matchId);
  const rows = await predictionRepo.scoredForMatch(matchId);
  const totals = new Map();
  for (const r of rows) {
    const e = totals.get(r.userId) ?? { userId: r.userId, name: r.user.name, points: 0, correct: 0, predictions: 0 };
    e.points += r.points;
    e.correct += r.points === 10 ? 1 : 0;
    e.predictions += 1;
    totals.set(r.userId, e);
  }
  const ranked = [...totals.values()]
    .sort((a, b) => b.points - a.points || b.correct - a.correct || a.name.localeCompare(b.name))
    .map((e, i) => ({ rank: i + 1, ...e }));
  return {
    entries: ranked.slice(0, 100),
    me: userId ? ranked.find((e) => e.userId === userId) ?? null : null,
  };
}
