// Socket.IO realtime hub. Mounted at /ws. Match and since are passed in the handshake query.
//
// Replay contract (see docs/websocket.md):
// - The server replays once per connection, from the handshake `since`, through the replay service.
// - A client sends `replay` only to recover a detected gap. Requests are coalesced per socket.
// - Every replay ends with `replay_done` followed by a `match_state` snapshot.
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { env } from '../config/env.js';
import { createReplayCoordinator } from '../services/replayService.js';

let io = null;

const room = (matchId) => `match:${matchId}`;
const toSeq = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : 0;
};

// Production dependencies. Repositories are loaded on first use so that importing this module does
// not create a Prisma client; tests inject in-memory equivalents through initRealtime options.
export const liveReplayDeps = {
  findMatch: async (id) => (await import('../repositories/matchRepository.js')).findMatch(id),
  findLastBall: async (id) => (await import('../repositories/matchRepository.js')).findLastBall(id),
  findBallsBetween: async (id, since, upTo, take) =>
    (await import('../repositories/matchRepository.js')).findBallsBetween(id, since, upTo, take),
  roomOf: room,
};

export function initRealtime(httpServer, redis = null, options = {}) {
  io = new Server(httpServer, {
    path: '/ws',
    cors: { origin: env.corsOrigin, credentials: true },
    pingInterval: 20000,
    pingTimeout: 20000,
  });
  // With Redis, the adapter fans every emit out to sockets on all instances via Redis Pub/Sub.
  if (redis) io.adapter(createAdapter(redis.pub, redis.sub));

  const coordinator = createReplayCoordinator(options.replayDeps ?? liveReplayDeps, options.replay ?? {});

  io.on('connection', (socket) => {
    const matchId = String(socket.handshake.query.matchId ?? '');
    const since = toSeq(socket.handshake.query.since);

    socket.on('replay', (payload) => {
      const p = payload && typeof payload === 'object' ? payload : {};
      const requested = p.matchId === undefined ? matchId : String(p.matchId);
      if (requested !== matchId) {
        socket.emit('error_event', {
          code: 'MATCH_MISMATCH',
          retryable: false,
          message: 'Replay must use the matchId of this connection',
        });
        return;
      }
      coordinator.request(socket, matchId, toSeq(p.since));
    });

    coordinator.request(socket, matchId, since);
  });
  return io;
}

export const broadcastBall = (dto) => io?.to(room(dto.matchId)).emit('ball', dto);
export const broadcastCommentary = (evt) => io?.to(room(evt.matchId)).emit('commentary', evt);
export const broadcastMatchState = (state) => io?.to(room(state.matchId)).emit('match_state', state);
export const broadcastChat = (matchId, msg) => io?.to(room(matchId)).emit('chat', msg);
