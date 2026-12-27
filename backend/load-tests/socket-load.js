import { io } from 'socket.io-client';

const URL = 'http://127.0.0.1:4000';
const CLIENTS = 50;
const TEST_DURATION_MS = 60_000;
const CONNECT_TIMEOUT_MS = 10_000;

const sockets = [];
const results = {
  connected: 0,
  connectErrors: 0,
  replayDone: 0,
  matchState: 0,
  unexpectedDisconnects: 0,
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connectClient(id) {
  return new Promise((resolve) => {
    const socket = io(URL, {
      path: '/ws',
      transports: ['websocket'],
      query: {
        matchId: 'demo',
        since: '0',
      },
      reconnection: false,
      timeout: CONNECT_TIMEOUT_MS,
    });

    sockets.push(socket);

    let settled = false;

    const finish = (success) => {
      if (settled) return;
      settled = true;
      resolve(success);
    };

    socket.on('connect', () => {
      results.connected++;
      finish(true);
    });

    socket.on('connect_error', (error) => {
      results.connectErrors++;
      console.error(`Client ${id} connect error: ${error.message}`);
      finish(false);
    });

    socket.on('replay_done', () => {
      results.replayDone++;
    });

    socket.on('match_state', () => {
      results.matchState++;
    });

    socket.on('disconnect', (reason) => {
      if (reason !== 'io client disconnect') {
        results.unexpectedDisconnects++;
      }
    });

    setTimeout(() => finish(false), CONNECT_TIMEOUT_MS + 1000);
  });
}

console.log(`Starting ${CLIENTS} Socket.IO clients...`);

const outcomes = await Promise.all(
  Array.from({ length: CLIENTS }, (_, i) => connectClient(i + 1)),
);

console.log('Connection phase complete.');
console.log(`Successful connections: ${outcomes.filter(Boolean).length}/${CLIENTS}`);

await wait(TEST_DURATION_MS);

for (const socket of sockets) {
  socket.disconnect();
}

console.log('\n===== SOCKET.IO LOAD TEST RESULTS =====');
console.log(`Clients attempted: ${CLIENTS}`);
console.log(`Connected: ${results.connected}`);
console.log(`Connection errors: ${results.connectErrors}`);
console.log(`Replay done events: ${results.replayDone}`);
console.log(`Match state events: ${results.matchState}`);
console.log(`Unexpected disconnects: ${results.unexpectedDisconnects}`);
console.log(`Test duration: ${TEST_DURATION_MS / 1000}s`);