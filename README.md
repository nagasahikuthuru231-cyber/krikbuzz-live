# Krikbuzz Live

A full-stack live cricket app. The demo match runs continuously. Fans follow ball-by-ball updates in real time, predict the runs in each over, chat, and ask questions answered from the stored match data.

## Features
- Always-live demo match, driven by a ball simulator that persists every delivery
- Realtime Socket.IO feed with reconnect replay and gap-free ordering
- Correct cricket scoring: legal and illegal balls, extras, wickets, overs and run rate
- Over predictions with buckets, locking, and idempotent scoring (10 points exact, 3 adjacent)
- Leaderboard, fan chat with rate limiting and moderation
- AI commentary (asynchronous, with deterministic fallback)
- Ask the Match, answered from database queries. Numbers are never calculated by the LLM
- JWT auth with bcrypt; fan and admin roles enforced on the server
- Admin dashboard to start and stop the simulator and view system health
- Redis-ready: Socket.IO adapter and single-leader simulator lock

## Tech stack
React + Vite + Tailwind, Axios, Socket.IO client, React Router, Lucide icons · Node.js, Express, Socket.IO, Prisma, PostgreSQL, Redis, JWT, bcrypt, zod · Vitest, Supertest.

## Folder structure
```
backend/   Express API, Socket.IO hub, simulator, Prisma schema, tests
frontend/  React app
docs/      architecture, API, WebSocket, database, setup
```

## Prerequisites
- Node.js 20+
- PostgreSQL 14+ (or `docker compose up -d postgres`)
- Redis 6+ (optional, for multi-instance; `docker compose up -d redis`)

## Local setup

```bash
# 1. Backend
cd backend
cp .env.example .env          # set DATABASE_URL and JWT_SECRET
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run dev                   # http://localhost:4000

# 2. Frontend (new terminal)
cd frontend
cp .env.example .env
npm install
npm run dev                   # http://localhost:5173
```

Open http://localhost:5173. The demo match starts on the backend automatically (`AUTO_START_SIMULATOR=true`). Log in as the admin (`ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`) to control the simulator.

## Environment variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Required in production |
| `JWT_EXPIRES_IN` | Token lifetime, default `7d` |
| `CORS_ORIGIN` | Frontend origin |
| `REDIS_URL` | Enables Redis adapter and simulator lock |
| `SIMULATOR_INTERVAL_MS` | Delay between deliveries, default `3000` |
| `INNINGS_BREAK_MS` | Break between innings, default `15000` |
| `AUTO_START_SIMULATOR` | Start the demo on boot, default `true` |
| `AI_PROVIDER` | `fallback` (default), `groq`, `openrouter` or `gemini` |
| `AI_API_KEY` | Key for the selected provider. Empty means fallback mode |
| `AI_MODEL` | Optional model override |
| `AI_TIMEOUT_MS` | Timeout for any AI call, default `4000` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Seeded admin account. Required in production |

## AI modes

**Fallback mode (no key, current default).** Commentary uses deterministic templates built from delivery fields. Moderation uses local rules. Ask the Match answers stats questions from SQL and says so when it cannot answer.

**Live mode.** Set `AI_PROVIDER` and `AI_API_KEY`. The same code paths call the provider. Moderation still applies local rules first, so an AI error never lets a blocked pattern through. The AI never changes a number: it only phrases facts it is given.

## Simulator behaviour
- One delivery every `SIMULATOR_INTERVAL_MS` (3 s by default), with outcomes weighted for a T20 mix
- Innings end at 10 wickets, 20 overs, or when a chase reaches the target. A break follows, then the next innings starts
- State is restored from the last persisted ball, so sequence numbers continue after a restart
- Only one instance runs the simulator. With Redis it holds a leased lock; the others stand by and take over if it fails

## API and WebSocket documentation
See `docs/api.md` and `docs/websocket.md`.

## Tests

```bash
cd backend
npm run test:unit            # pure rules: scoring, engine, moderation, ask, rate limit (no database)
npm run test:integration     # API and realtime tests, needs DATABASE_URL with migrations applied
```

Integration and realtime suites are skipped when `DATABASE_URL` is not set.

## Deployment

**Backend (Render or Railway).** Build `npm install && npx prisma generate`. Start with `npx prisma migrate deploy && npm start`. Set the env vars above, including `REDIS_URL` from a managed Redis, and `JWT_SECRET`, `ADMIN_PASSWORD`, `CORS_ORIGIN` (the Vercel URL). Run two instances to exercise the Redis adapter.

**Frontend (Vercel).** Root directory `frontend`, build `npm run build`, output `dist`. Set `VITE_API_URL=https://<backend>/api` and `VITE_WS_URL=https://<backend>`. Add a rewrite so client routes serve `index.html`.

## Known limitations
- The chat rate limiter is per instance. Use Redis-backed counters for strict limits across instances.
- The demo squads and statistics are fictional.
- Bonus features (push notifications, voice Ask, innings summary) are not implemented.
- The load test covers 50 local clients. Run it against deployed infrastructure before making capacity claims.
