# Architecture

```
Browser (React/Vite)
  ├── REST (axios)  ──► Express routes → controllers → services → repositories → Prisma → PostgreSQL
  └── Socket.IO (/ws) ──► realtime hub (sockets/hub.js) ◄── simulator (single leader)
                                   │
                          Redis Pub/Sub (Socket.IO adapter, when REDIS_URL is set)
```

- **Controllers** parse input with zod and shape HTTP responses.
- **Services** hold business rules (predictions, chat, ask, auth).
- **Repositories** are the only code that touches Prisma.
- **Simulator** drives the demo match: persist first, then broadcast, then commentary asynchronously.
- **Pure modules** (`simulator/engine.js`, `services/predictionRules.js`, `ai/askIntent.js`) hold the rules and are unit tested without a database.
- **AI** sits behind `ai/provider.js`. Groq, OpenRouter and Gemini all use the OpenAI chat shape. Without a key, the fallback provider is used.

## Consistency guarantees
- `(matchId, seq)` is unique, so a delivery cannot be stored twice.
- Ball writes and prediction placement both take a row lock on the match, so a prediction cannot land after its over starts.
- Over settlement is idempotent: rows are updated only while `scored = false`.
