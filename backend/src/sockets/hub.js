// Socket.IO realtime hub. Mounted at /ws. Match and since are passed in the handshake query.
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { env } from '../config/env.js';
import * as matchRepo from '../repositories/matchRepository.js';
import { toBallDto } from '../services/ballDto.js';

const PAGE_SIZE = 500;
let io = null;

const room = (matchId) => `match:${matchId}`;
const toSeq = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : 0;
};

export function initRealtime(httpServer, redis = null) {
  io = new Server(httpServer, {
    path: '/ws',
    cors: { origin: env.corsOrigin, credentials: true },
    pingInterval: 20000,
    pingTimeout: 20000,
  });
  // With Redis, the adapter fans every emit out to sockets on all instances via Redis Pub/Sub.
  if (redis) io.adapter(createAdapter(redis.pub, redis.sub));

  io.on('connection', (socket) => {
    const matchId = String(socket.handshake.query.matchId ?? '');
    const since = toSeq(socket.handshake.query.since);
    // Clients ask for a replay on connect, after a reconnect, or when they detect a gap.
    socket.on('replay', (payload = {}) =>
      replayTo(socket, String(payload.matchId ?? matchId), toSeq(payload.since)),
    );
    replayTo(socket, matchId, since);
  });
  return io;
}

// Joins the room first, then replays from the DB. Live balls that arrive during replay are
// deduplicated and reordered by the client using seq numbers.
async function replayTo(socket, matchId, since) {
  try {
    if (!matchId || !(await matchRepo.findMatch(matchId))) {
      socket.emit('error_event', { message: 'Unknown match' });
      return;
    }
    socket.join(room(matchId));
    let cursor = since;
    let lastSeq = since;
    for (;;) {
      const page = await matchRepo.findBallsSince(matchId, cursor, PAGE_SIZE);
      for (const ball of page) socket.emit('ball', toBallDto(ball));
      if (page.length) {
        cursor = page[page.length - 1].seq;
        lastSeq = cursor;
      }
      if (page.length < PAGE_SIZE) break;
    }
    socket.emit('replay_done', { matchId, lastSeq });
  } catch (err) {
    console.error('[realtime] replay failed:', err.message);
    socket.emit('error_event', { message: 'Replay failed, please reconnect' });
  }
}

export const broadcastBall = (dto) => io?.to(room(dto.matchId)).emit('ball', dto);
export const broadcastCommentary = (evt) => io?.to(room(evt.matchId)).emit('commentary', evt);
export const broadcastMatchState = (state) => io?.to(room(state.matchId)).emit('match_state', state);
export const broadcastChat = (matchId, msg) => io?.to(room(matchId)).emit('chat', msg);
