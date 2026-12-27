import { prisma } from '../config/prisma.js';

const db = (tx) => tx ?? prisma;

export const findMatch = (id, tx) => db(tx).match.findUnique({ where: { id } });
export const listMatches = () => prisma.match.findMany({ orderBy: { createdAt: 'asc' } });
export const upsertMatch = (data) => prisma.match.upsert({ where: { id: data.id }, update: {}, create: data });
export const updateMatch = (id, data, tx) => db(tx).match.update({ where: { id }, data });

// Serialises writers for one match: simulator ball writes and prediction placement
// both take this row lock, so a prediction can never slip in after an over has started.
export const lockMatchRow = (tx, matchId) =>
  tx.$queryRaw`SELECT id FROM "Match" WHERE id = ${matchId} FOR UPDATE`;

export const findLastBall = (matchId, tx) =>
  db(tx).ball.findFirst({ where: { matchId }, orderBy: { seq: 'desc' } });

export const createBall = (data, tx) => db(tx).ball.create({ data });

export const findBallsBetween = (matchId, since, upTo, take) =>
  prisma.ball.findMany({
    where: { matchId, seq: { gt: since, lte: upTo } },
    orderBy: { seq: 'asc' },
    take,
    include: { commentary: { select: { text: true } } },
  });

export const findBallsSince = (matchId, since, take) =>
  prisma.ball.findMany({
    where: { matchId, seq: { gt: since } },
    orderBy: { seq: 'asc' },
    take,
    include: { commentary: { select: { text: true } } },
  });

export const findOverBalls = (matchId, innings, overNumber, tx) =>
  db(tx).ball.findMany({
    where: { matchId, innings, overNumber },
    select: { runs: true, extras: true },
  });

export const overHasBalls = async (tx, matchId, innings, overNumber) =>
  (await tx.ball.count({ where: { matchId, innings, overNumber } })) > 0;

export const runsByBatter = (matchId) =>
  prisma.ball.groupBy({ by: ['batter'], where: { matchId }, _sum: { runs: true } });

export const countFours = (matchId, batter) =>
  prisma.ball.count({ where: { matchId, batter, runs: 4 } });

export const saveCommentary = (ballId, text) => prisma.commentary.create({ data: { ballId, text } });
