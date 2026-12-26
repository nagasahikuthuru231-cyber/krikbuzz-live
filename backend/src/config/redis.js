import { createClient } from 'redis';
import { env } from './env.js';
import { setLockClient } from '../simulator/leader.js';

export async function connectRedis() {
  if (!env.redisUrl) {
    console.log('[redis] REDIS_URL not set: running in single-instance mode');
    return null;
  }
  const pub = createClient({ url: env.redisUrl });
  const sub = pub.duplicate();
  pub.on('error', (err) => console.error('[redis:pub]', err.message));
  sub.on('error', (err) => console.error('[redis:sub]', err.message));
  await Promise.all([pub.connect(), sub.connect()]);
  setLockClient(pub);
  console.log('[redis] connected: Socket.IO adapter and simulator lock enabled');
  return { pub, sub };
}
