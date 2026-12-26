import { env } from '../config/env.js';
import { DEMO_MATCH } from './config.js';
import { pickOutcome } from './engine.js';
import { advanceMatch, startNextInnings } from '../services/deliveryService.js';
import * as matchRepo from '../repositories/matchRepository.js';
import { toBallDto } from '../services/ballDto.js';
import { generateCommentary } from '../ai/commentary.js';
import { acquireLeaderLock, renewLeaderLock, releaseLeaderLock, getDesired, instanceId } from './leader.js';
import * as hub from '../sockets/hub.js';

const MATCH_ID = DEMO_MATCH.id;
const LEASE_RENEW_MS = 5000;
const STANDBY_MS = 5000;

let running = false;
let busy = false;
let tickTimer = null;
let leaseTimer = null;
let standbyTimer = null;
let breakUntil = 0;
let startedAt = null;

export function getSimulatorStatus() {
  return { running, intervalMs: env.simulatorIntervalMs, startedAt, breakUntil: breakUntil || null, instance: instanceId };
}

const stateDto = (m) => ({
  type: 'match_state',
  matchId: m.id,
  status: m.status,
  currentInnings: m.currentInnings,
  target: m.status === 'live' ? m.target : null,
  teamA: m.teamA,
  teamB: m.teamB,
});

export async function startSimulator() {
  if (running) return { started: false, reason: 'already running on this instance' };
  const match = await matchRepo.findMatch(MATCH_ID);
  if (!match) throw new Error('Demo match missing; bootstrap has not run');
  if (!(await acquireLeaderLock(MATCH_ID))) {
    return { started: false, reason: 'another instance holds the simulator lock' };
  }
  running = true;
  startedAt = new Date().toISOString();
  if (match.status === 'break') breakUntil = Date.now() + env.inningsBreakMs;
  leaseTimer = setInterval(async () => {
    const ok = await renewLeaderLock(MATCH_ID).catch(() => false);
    if (!ok) {
      console.warn('[simulator] lost leadership, stopping');
      await stopSimulator();
    }
  }, LEASE_RENEW_MS);
  tickTimer = setInterval(tick, env.simulatorIntervalMs);
  console.log(`[simulator] started on instance ${instanceId.slice(0, 8)}`);
  return { started: true };
}

export async function stopSimulator() {
  clearInterval(tickTimer);
  clearInterval(leaseTimer);
  tickTimer = null;
  leaseTimer = null;
  running = false;
  startedAt = null;
  await releaseLeaderLock(MATCH_ID).catch(() => {});
  console.log('[simulator] stopped');
}

// Standby instances periodically try to take over if the desired state is "running".
export function startStandby() {
  if (standbyTimer) return;
  standbyTimer = setInterval(async () => {
    if (running) return;
    try {
      if (await getDesired()) await startSimulator();
    } catch (err) {
      console.warn('[simulator] standby attempt failed:', err.message);
    }
  }, STANDBY_MS);
}

async function tick() {
  if (busy || !running) return;
  busy = true;
  try {
    const match = await matchRepo.findMatch(MATCH_ID);
    if (match.status === 'break') {
      if (Date.now() < breakUntil) return;
      const next = await startNextInnings(MATCH_ID);
      hub.broadcastMatchState(stateDto(next));
      return;
    }

    // Persist first, then broadcast. Only the instance that wrote the ball emits it.
    const result = await advanceMatch(MATCH_ID, pickOutcome());
    hub.broadcastBall(toBallDto(result.ball));

    if (result.inningsEnded) {
      breakUntil = Date.now() + env.inningsBreakMs;
      hub.broadcastMatchState(stateDto(result.match));
    }
    // Commentary is generated off the critical path; the score is already live.
    void attachCommentary(result.ball);
  } catch (err) {
    console.error('[simulator] tick failed:', err.message);
  } finally {
    busy = false;
  }
}

async function attachCommentary(ball) {
  try {
    const text = await generateCommentary(ball);
    await matchRepo.saveCommentary(ball.id, text);
    hub.broadcastCommentary({ type: 'commentary', matchId: ball.matchId, seq: ball.seq, text });
  } catch (err) {
    console.warn(`[commentary] failed for seq ${ball.seq}:`, err.message);
  }
}
