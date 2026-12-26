import bcrypt from 'bcryptjs';
import { env } from './config/env.js';
import { DEMO_MATCH } from './simulator/config.js';
import * as matchRepo from './repositories/matchRepository.js';
import * as userRepo from './repositories/userRepository.js';

// Idempotent startup seeding: the always-live demo match and the first admin account.
export async function bootstrap() {
  await matchRepo.upsertMatch({
    id: DEMO_MATCH.id,
    name: DEMO_MATCH.name,
    teamA: DEMO_MATCH.teamA,
    teamB: DEMO_MATCH.teamB,
    status: 'live',
    currentInnings: 1,
  });

  let password = env.adminPassword;
  if (!password) {
    if (env.nodeEnv === 'production') {
      console.warn('[bootstrap] ADMIN_PASSWORD not set; no admin account created');
      return;
    }
    password = 'Admin@12345';
    console.warn('[bootstrap] ADMIN_PASSWORD not set; using development default');
  }
  if (!(await userRepo.findByEmail(env.adminEmail))) {
    await userRepo.create({
      name: 'Krikbuzz Admin',
      email: env.adminEmail,
      role: 'admin',
      passwordHash: await bcrypt.hash(password, 12),
    });
    console.log(`[bootstrap] admin account created: ${env.adminEmail}`);
  }
}
