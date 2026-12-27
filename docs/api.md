# REST API

All routes are under `/api`. Authenticated routes need `Authorization: Bearer <token>`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | none | `{ "status": "ok" }` |
| POST | `/auth/signup` | none | Create a fan account, returns `{ token, user }` |
| POST | `/auth/login` | none | Returns `{ token, user }` |
| GET | `/auth/me` | user | Current user |
| GET | `/matches` | none | Available matches, including `demo` |
| GET | `/matches/:id/balls?since=<seq>` | none | Deliveries with `seq > since`, ascending |
| GET | `/matches/:id/scoreboard` | none | Innings state, run rate, batter and bowler |
| GET | `/matches/:id/predictions/state` | optional | Open over, lock state, your prediction, last result |
| POST | `/matches/:id/predictions` | user | Body `{ innings, over, bucket }`. Buckets: `0-5`, `6-10`, `11+` |
| GET | `/matches/:id/leaderboard` | optional | Ranked entries and your position |
| GET | `/matches/:id/chat` | none | Recent approved messages. Optional `?after=<messageId>` returns up to 100 approved messages after that message, oldest first, with `hasMore`. `reset: true` means the cursor is unknown, so treat the returned list as a fresh window |
| POST | `/matches/:id/chat` | user | Body `{ text }`. 422 if moderated, 429 if rate limited |
| POST | `/matches/:id/ask` | none | Body `{ question }`, returns `{ answer, source }` |
| POST | `/matches/:id/simulate` | admin | Body `{ action: "start" \| "stop" }` |
| GET | `/admin/status` | admin | Simulator, health and AI mode |

Errors use `{ "error": "...", "details": [...] }`. Validation failures return 400, unauthenticated 401, forbidden 403, conflicts 409.
