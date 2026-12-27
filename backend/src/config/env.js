import 'dotenv/config';

const num = (v, fallback) => (v === undefined || v === '' ? fallback : Number(v));

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: num(process.env.PORT, 4000),
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigin: process.env.CORS_ORIGIN || 'https://krikbuzz-live-one-rust.vercel.app',
  CORS_ORIGIN:'https://krikbuzz-live-one-rust.vercel.app',
  redisUrl: process.env.REDIS_URL || '',
  simulatorIntervalMs: num(process.env.SIMULATOR_INTERVAL_MS, 3000),
  inningsBreakMs: num(process.env.INNINGS_BREAK_MS, 15000),
  autoStartSimulator: (process.env.AUTO_START_SIMULATOR ?? 'true') !== 'false',
  aiProvider: (process.env.AI_PROVIDER || 'fallback').toLowerCase(),
  aiApiKey: process.env.AI_API_KEY || '',
  aiModel: process.env.AI_MODEL || '',
  aiTimeoutMs: num(process.env.AI_TIMEOUT_MS, 4000),
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.local').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
};

if (!env.jwtSecret) {
  if (env.nodeEnv === 'production') throw new Error('JWT_SECRET must be set in production');
  env.jwtSecret = 'dev-only-insecure-secret';
  console.warn('[config] JWT_SECRET not set; using an insecure development secret');
}
