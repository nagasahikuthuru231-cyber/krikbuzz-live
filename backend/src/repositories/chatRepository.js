import { prisma } from '../config/prisma.js';

const withUser = { user: { select: { name: true } } };

export const createMessage = (data) => prisma.chatMessage.create({ data, include: withUser });

export const findMessageInMatch = (matchId, id) =>
  prisma.chatMessage.findFirst({ where: { id, matchId }, select: { id: true, createdAt: true } });

// Approved messages strictly after the cursor message, oldest first.
export const approvedAfter = (matchId, cursor, take) =>
  prisma.chatMessage.findMany({
    where: {
      matchId,
      moderationStatus: 'approved',
      OR: [
        { createdAt: { gt: cursor.createdAt } },
        { createdAt: cursor.createdAt, id: { gt: cursor.id } },
      ],
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take,
    include: withUser,
  });

export async function recentApproved(matchId, take = 50) {
  const rows = await prisma.chatMessage.findMany({
    where: { matchId, moderationStatus: 'approved' },
    orderBy: { createdAt: 'desc' },
    take,
    include: withUser,
  });
  return rows.reverse();
}
