
import { io } from 'socket.io-client';
import { performance } from 'node:perf_hooks';

const BASE_URL = 'http://127.0.0.1:4000';
const CLIENTS = 50;
const TEST_DURATION_MS = 60_000;
const REQUEST_INTERVAL_MS = 12_000;
const CONNECT_TIMEOUT_MS = 10_000;

const endpoints = [
  '/api/matches',
  '/api/matches/demo/scoreboard',
  '/api/matches/demo/balls?since=0',
  '/api/matches/demo/predictions/state',
  '/api/matches/demo/leaderboard',
  '/api/matches/demo/chat',
];

const clients = [];
const eventRecipients = new Map();
const latencies = [];
const statusCounts = new Map();
const endpointCounts = new Map();
const requestErrors = [];

let measurementStarted = false;
let unexpectedDisconnects = 0;
let failedRequests = 0;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function percentile(values, p) {
  if (!values.length) return 0;

  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil((p / 100) * sorted.length) - 1;

  return sorted[Math.max(0, index)];
}

function createClient(id) {
  const socket = io(BASE_URL, {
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

    socket.on('connect', () => {});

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

      if (!Number.isInteger(seq) || seq <= client.baselineSeq) return;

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

async function makeRequest(userId, requestNumber) {
  const endpointIndex = (userId + requestNumber) % endpoints.length;
  const endpoint = endpoints[endpointIndex];
  const url = `${BASE_URL}${endpoint}`;

  endpointCounts.set(endpoint, (endpointCounts.get(endpoint) || 0) + 1);

  const start = performance.now();

  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(8000),
    });

    await response.text();

    const duration = performance.now() - start;

    latencies.push(duration);
    statusCounts.set(
      response.status,
      (statusCounts.get(response.status) || 0) + 1,
    );

    if (!response.ok) {
      failedRequests++;

      if (requestErrors.length < 10) {
        requestErrors.push(`${endpoint}: HTTP ${response.status}`);
      }
    }
  } catch (error) {
    failedRequests++;

    if (requestErrors.length < 10) {
      requestErrors.push(`${endpoint}: ${error.message}`);
    }
  }
}

async function simulateUser(userId, endTime) {
  // Stagger the first request to avoid a sudden burst.
  await delay((userId - 1) * 240);

  let requestNumber = 0;

  while (Date.now() < endTime) {
    await makeRequest(userId, requestNumber);
    requestNumber++;

    await delay(REQUEST_INTERVAL_MS);
  }
}

try {
  console.log(`Connecting ${CLIENTS} Socket.IO clients...`);

  const connections = Array.from(
    { length: CLIENTS },
    (_, index) => createClient(index + 1),
  );

  await Promise.all(connections.map((client) => client.ready));

  console.log('All clients connected and replay-ready.');
  console.log('Starting mixed workload test...');

  measurementStarted = true;

  const startTime = Date.now();
  const endTime = startTime + TEST_DURATION_MS;

  await Promise.all(
    Array.from(
      { length: CLIENTS },
      (_, index) => simulateUser(index + 1, endTime),
    ),
  );

  // Allow any in-flight live events to arrive.
  await delay(1000);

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

  console.log('\n========== MIXED WORKLOAD RESULTS ==========');
  console.log(`Virtual users: ${CLIENTS}`);
  console.log(`Test duration: ${TEST_DURATION_MS / 1000}s`);
  console.log(`Total HTTP requests: ${latencies.length + failedRequests}`);
  console.log(`Successful HTTP requests: ${latencies.length}`);
  console.log(`Failed HTTP requests: ${failedRequests}`);

  console.log('\n--- HTTP response times ---');

  if (latencies.length) {
    const successfulLatencies = latencies.filter((_, index) => true);

    console.log(
      `Average: ${(successfulLatencies.reduce((a, b) => a + b, 0) / successfulLatencies.length).toFixed(2)} ms`,
    );
    console.log(`p95: ${percentile(successfulLatencies, 95).toFixed(2)} ms`);
    console.log(`p99: ${percentile(successfulLatencies, 99).toFixed(2)} ms`);
    console.log(`Maximum: ${Math.max(...successfulLatencies).toFixed(2)} ms`);
  }

  console.log('\n--- HTTP status codes ---');

  for (const [status, count] of statusCounts) {
    console.log(`${status}: ${count}`);
  }

  console.log('\n--- Requests by endpoint ---');

  for (const [endpoint, count] of endpointCounts) {
    console.log(`${endpoint}: ${count}`);
  }

  console.log('\n--- Live ball delivery ---');
  console.log(`Distinct live events received: ${totalEvents}`);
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

  console.log(`Unexpected socket disconnects: ${unexpectedDisconnects}`);

  if (requestErrors.length) {
    console.log('\n--- First request errors ---');
    requestErrors.forEach((error) => console.log(error));
  }

  for (const [seq, recipients] of events) {
    if (recipients.size !== CLIENTS) {
      console.log(
        `Ball sequence ${seq}: ${recipients.size}/${CLIENTS} clients`,
      );
    }
  }
} catch (error) {
  console.error('\nMIXED LOAD TEST FAILED:', error.message);
} finally {
  measurementStarted = false;

  for (const client of clients) {
    client.socket.disconnect();
  }
}
