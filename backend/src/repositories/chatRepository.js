import { prisma } from '../config/prisma.js';

const withUser = { user: { select: { name: true } } };

export const createMessage = (data) => prisma.chatMessage.create({ data, include: withUser });

export async function recentApproved(matchId, take = 50) {
  const rows = await prisma.chatMessage.findMany({
    where: { matchId, moderationStatus: 'approved' },
    orderBy: { createdAt: 'desc' },
    take,
    include: withUser,
  });
  return rows.reverse();
}
