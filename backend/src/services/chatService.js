import * as chatRepo from '../repositories/chatRepository.js';
import { moderateMessage } from '../ai/moderation.js';
import { RateLimiter } from './rateLimiter.js';
import { HttpError } from '../utils/httpError.js';
import * as hub from '../sockets/hub.js';

const chatLimiter = new RateLimiter({ limit: 5, windowMs: 10_000 });

export const toChatDto = (m) => ({
  id: m.id,
  matchId: m.matchId,
  userId: m.userId,
  displayName: m.user?.name ?? 'Fan',
  text: m.text,
  createdAt: m.createdAt,
});

export async function getHistory(matchId) {
  return (await chatRepo.recentApproved(matchId)).map(toChatDto);
}

export async function postMessage({ matchId, user, text }) {
  if (!chatLimiter.hit(user.id)) {
    throw new HttpError(429, 'Slow down: maximum 5 messages every 10 seconds');
  }
  // Moderation runs in the request path only. It never touches the ball pipeline.
  const verdict = await moderateMessage(text);
  const row = await chatRepo.createMessage({
    userId: user.id,
    matchId,
    text,
    moderationStatus: verdict.flagged ? 'blocked' : 'approved',
  });
  if (verdict.flagged) throw new HttpError(422, 'Message blocked by moderation');
  const dto = toChatDto(row);
  hub.broadcastChat(matchId, dto);
  return dto;
}
