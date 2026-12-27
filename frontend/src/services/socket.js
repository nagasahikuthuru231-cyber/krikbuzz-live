import { io as defaultIo } from 'socket.io-client';

const defaultUrl = () => import.meta.env.VITE_WS_URL || window.location.origin;

// Connects to the realtime hub at /ws. The handshake carries the match and the resume point.
// `getSince` returns the client's last applied seq. It is re-read on every reconnect attempt, so a
// reconnect resumes from where the client actually is rather than from the first connection's value.
export function createMatchSocket(matchId, getSince = () => 0, { url, ioFn = defaultIo } = {}) {
  const socket = ioFn(url ?? defaultUrl(), {
    path: '/ws',
    query: { matchId, since: getSince() },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
  });
  // socket.io opens a fresh engine on every attempt and reads manager options at that point.
  socket.io.on('reconnect_attempt', () => {
    socket.io.opts.query = { matchId, since: getSince() };
  });
  return socket;
}
