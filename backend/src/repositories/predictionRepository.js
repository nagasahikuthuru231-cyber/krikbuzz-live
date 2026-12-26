import { prisma } from '../config/prisma.js';
import { scorePrediction } from '../services/predictionRules.js';

const db = (tx) => tx ?? prisma;

export const findUserPrediction = (userId, matchId, innings, overNumber, tx) =>
  db(tx).prediction.findUnique({
    where: { userId_matchId_innings_overNumber: { userId, matchId, innings, overNumber } },
  });

export const createPrediction = (data) => prisma.prediction.create({ data });

export const scoredForMatch = (matchId) =>
  prisma.prediction.findMany({
    where: { matchId, scored: true },
    select: { userId: true, points: true, user: { select: { name: true } } },
  });

// Idempotent settlement: only rows still unscored are touched, inside the caller's transaction.
export async function settleOver(tx, matchId, innings, overNumber, actualBucket) {
  const pending = await tx.prediction.findMany({
    where: { matchId, innings, overNumber, scored: false },
    select: { id: true, bucket: true },
  });
  for (const p of pending) {
    await tx.prediction.updateMany({
      where: { id: p.id, scored: false },
      data: { points: scorePrediction(p.bucket, actualBucket), scored: true },
    });
  }
  return pending.length;
}

// Predictions for overs that will never be bowled (innings ended early) are settled with 0 points.
export function voidOverdueForInnings(tx, matchId, innings, afterOver) {
  return tx.prediction.updateMany({
    where: { matchId, innings, scored: false, overNumber: { gt: afterOver } },
    data: { points: 0, scored: true },
  });
}
