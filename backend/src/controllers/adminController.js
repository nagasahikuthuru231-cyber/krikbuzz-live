import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { getSimulatorStatus } from '../simulator/simulator.js';
import { getAIProvider } from '../ai/provider.js';
import { getDesired } from '../simulator/leader.js';

export async function status(_req, res) {
  let database = 'ok';
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    database = 'unreachable';
  }
  const provider = getAIProvider();
  res.json({
    simulator: getSimulatorStatus(),
    desired: await getDesired(),
    health: { database, redis: env.redisUrl ? 'configured' : 'not configured', uptimeSeconds: Math.round(process.uptime()) },
    ai: { provider: provider.name, mode: provider.enabled ? 'live' : 'fallback' },
  });
}
