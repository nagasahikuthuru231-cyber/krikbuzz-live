# Database

Prisma schema: `backend/prisma/schema.prisma`.

| Model | Key constraints |
|---|---|
| User | `email` unique; `role` is `fan` or `admin` |
| Match | Demo match id `demo` |
| Ball | `(matchId, seq)` unique; index on `(matchId, innings, overNumber)` |
| Commentary | `ballId` unique |
| Prediction | `(userId, matchId, innings, overNumber)` unique; index on `(matchId, innings, overNumber, scored)` |
| ChatMessage | index on `(matchId, createdAt)` |

Create the first migration once Postgres is running:

```bash
cd backend
npx prisma migrate dev --name init
```

Production uses `npx prisma migrate deploy`.
