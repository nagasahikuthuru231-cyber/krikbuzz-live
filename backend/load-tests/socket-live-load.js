
import { io } from 'socket.io-client';

const URL = 'http://127.0.0.1:4000';
const CLIENTS = 50;
const TEST_DURATION_MS = 30_000;
const CONNECT_TIMEOUT_MS = 10_000;

const clients = [];
const eventRecipients = new Map();

let measurementStarted = false;
let unexpectedDisconnects = 0;

function createClient(id) {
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

  const client = {
    id,
    socket,
    connected: false,
    replayDone: false,
    matchState: false,
    baselineSeq: 0,
  };

  client.ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Client ${id} readiness timeout`));
    }, CONNECT_TIMEOUT_MS + 5000);

    const checkReady = () => {
      if (client.replayDone && client.matchState) {
        clearTimeout(timeout);
        resolve();
      }
    };

    socket.on('connect', () => {
      client.connected = true;
    });

    socket.on('connect_error', (err) => {
      clearTimeout(timeout);
      reject(new Error(`Client ${id}: ${err.message}`));
    });

    socket.on('replay_done', (data) => {
      client.replayDone = true;
      client.baselineSeq = Number(data.lastSeq) || 0;
      checkReady();
    });

    socket.on('match_state', () => {
      client.matchState = true;
      checkReady();
    });

    socket.on('ball', (ball) => {
      if (!measurementStarted) return;
      if (ball.matchId !== 'demo') return;

      const seq = Number(ball.seq);

      if (!Number.isInteger(seq) || seq <= client.baselineSeq) {
        return;
      }

      if (!eventRecipients.has(seq)) {
        eventRecipients.set(seq, new Set());
      }

      eventRecipients.get(seq).add(id);
    });

    socket.on('disconnect', (reason) => {
      if (measurementStarted && reason !== 'io client disconnect') {
        unexpectedDisconnects++;
      }
    });
  });

  clients.push(client);
  return client;
}

try {
  console.log(`Connecting ${CLIENTS} clients...`);

  const connections = Array.from(
    { length: CLIENTS },
    (_, i) => createClient(i + 1),
  );

  await Promise.all(connections.map((client) => client.ready));

  console.log('All clients connected and replay-ready.');
  console.log('Starting live-ball measurement...');

  measurementStarted = true;

  await new Promise((resolve) => {
    setTimeout(resolve, TEST_DURATION_MS);
  });

  const events = [...eventRecipients.entries()];
  const totalEvents = events.length;

  const completeEvents = events.filter(
    ([, recipients]) => recipients.size === CLIENTS,
  ).length;

  const actualDeliveries = events.reduce(
    (total, [, recipients]) => total + recipients.size,
    0,
  );

  const expectedDeliveries = totalEvents * CLIENTS;

  console.log('\n===== LIVE BALL DELIVERY RESULTS =====');
  console.log(`Clients: ${CLIENTS}`);
  console.log(`Test duration: ${TEST_DURATION_MS / 1000}s`);
  console.log(`Distinct live ball events: ${totalEvents}`);
  console.log(`Expected deliveries: ${expectedDeliveries}`);
  console.log(`Actual deliveries: ${actualDeliveries}`);
  console.log(`Fully delivered events: ${completeEvents}/${totalEvents}`);

  if (expectedDeliveries > 0) {
    console.log(
      `Delivery success rate: ${(
        (actualDeliveries / expectedDeliveries) * 100
      ).toFixed(2)}%`,
    );
  }

  console.log(`Unexpected disconnects: ${unexpectedDisconnects}`);

  for (const [seq, recipients] of events) {
    if (recipients.size !== CLIENTS) {
      console.log(
        `Sequence ${seq}: received by ${recipients.size}/${CLIENTS} clients`,
      );
    }
  }
} catch (error) {
  console.error('TEST FAILED:', error.message);
} finally {
  measurementStarted = false;

  for (const client of clients) {
    client.socket.disconnect();
  }
}
