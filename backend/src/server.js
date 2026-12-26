import http from 'node:http';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { connectRedis } from './config/redis.js';
import { createApp } from './app.js';
import { bootstrap } from './bootstrap.js';
import { initRealtime } from './sockets/hub.js';
import { startSimulator, startStandby, stopSimulator } from './simulator/simulator.js';
import { getDesired } from './simulator/leader.js';

const redis = await connectRedis();
await bootstrap();

const server = http.createServer(createApp());
initRealtime(server, redis);

server.listen(env.port, () => {
  console.log(`[server] Krikbuzz Live API on http://localhost:${env.port} (AI: ${env.aiProvider})`);
});

// Standby keeps one instance ready to take over the simulator if the leader fails.
startStandby();
if (await getDesired()) {
  const result = await startSimulator();
  if (!result.started) console.log(`[simulator] not started here: ${result.reason}`);
}

async function shutdown(signal) {
  console.log(`[server] ${signal} received, shutting down`);
  await stopSimulator();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err));
