import { io } from 'socket.io-client';

// Connects to the realtime hub at /ws. matchId and since travel in the handshake query.
export function createMatchSocket(matchId, since = 0) {
  const url = import.meta.env.VITE_WS_URL || window.location.origin;
  return io(url, {
    path: '/ws',
    query: { matchId, since },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
  });
}
