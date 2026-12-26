// Redis-backed leader lock so only one backend instance runs the simulator.
// Without Redis, the process is the only instance and always holds the lock.
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';

export const instanceId = randomUUID();
const LEASE_MS = 15000;
const DESIRED_KEY = 'krikbuzz:simulator:desired';
let client = null;
let desiredMem = null;

export function setLockClient(redisClient) {
  client = redisClient;
}

const lockKey = (resource) => `krikbuzz:lock:${resource}`;

export async function acquireLeaderLock(resource) {
  if (!client) return true;
  const res = await client.set(lockKey(resource), instanceId, { NX: true, PX: LEASE_MS });
  return res === 'OK';
}

export async function renewLeaderLock(resource) {
  if (!client) return true;
  const script = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end";
  const res = await client.eval(script, { keys: [lockKey(resource)], arguments: [instanceId, String(LEASE_MS)] });
  return Number(res) === 1;
}

export async function releaseLeaderLock(resource) {
  if (!client) return;
  const script = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
  await client.eval(script, { keys: [lockKey(resource)], arguments: [instanceId] });
}

// Desired state is shared, so an admin "stop" also stops standby instances from taking over.
export async function getDesired() {
  if (client) {
    const v = await client.get(DESIRED_KEY);
    if (v !== null) return v === '1';
  }
  return desiredMem ?? env.autoStartSimulator;
}

export async function setDesired(value) {
  desiredMem = value;
  if (client) await client.set(DESIRED_KEY, value ? '1' : '0');
}
