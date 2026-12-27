# Realtime (Socket.IO at /ws)

Connect with the handshake query: `/ws?matchId=demo&since=<lastSeq>`, where `since` is the last `seq` the client has applied (0 for a fresh client). The client sends this value on every reconnect attempt, so a reconnect resumes from where the client actually is.

The server replays once per connection through the replay service: it joins the socket to the match room, then sends every delivery with `seq > since` in ascending order, then `replay_done`, then a `match_state` snapshot. The client does not request a replay on connect.

## Bounded replay
A replay carries at most 300 deliveries (`REPLAY_WINDOW`). If the client is further behind:
- The server sends `replay_gap { matchId, from, to }`: deliveries `from+1..to` will not be sent. The client continues from `to`. A client that held no state simply starts from `to`.
- The `replay_done` payload then has `truncated: true`.

If the client is ahead of the server (for example after the database was reset), the server sends `resync_required { matchId, latestSeq }` and no deliveries. The client resets and replays from 0.

## Server → client events
| Event | Payload |
|---|---|
| `ball` | Delivery DTO: `type:"ball"`, `seq`, `matchId`, `innings`, `over`, `ball`, `batter`, `bowler`, `runs`, `extras`, `extraType`, `legal`, `wicket`, `wicketType`, `score`, `wickets`, `legalBalls`, `overs`, `timestamp`, `commentary`, `nextBatter`, `nextBowler` |
| `commentary` | `{ seq, text }`, sent after the ball, once AI or the fallback has produced it |
| `match_state` | `{ matchId, name, status, currentInnings, target, teamA, teamB }`. Sent after every replay and on innings changes. `target` is null unless the match is live |
| `replay_done` | `{ matchId, lastSeq, from, truncated }` (`from` and `truncated` are new) |
| `replay_gap` | `{ matchId, from, to }` (new) |
| `resync_required` | `{ matchId, latestSeq }` (new) |
| `chat` | Chat message DTO |
| `error_event` | `{ code, retryable, message }`. `code` is one of `REPLAY_FAILED` and `REPLAY_TIMEOUT` (retryable), or `UNKNOWN_MATCH` and `MATCH_MISMATCH` (not retryable). `message` is unchanged |

## Client → server
| Event | Payload | Effect |
|---|---|---|
| `replay` | `{ matchId, since }` | Re-sends deliveries after `since`. Used only to recover a detected gap. `matchId` must equal the connection's match, otherwise `MATCH_MISMATCH` |

Replays are throttled per socket: at most one runs at a time, a new one starts at most once per 500 ms, and requests that arrive meanwhile collapse into one follow-up from the lowest requested `seq`. A replay that does not finish within 5 s is reported as `REPLAY_TIMEOUT`.

## Client ordering rules (`services/feedSync.js`)
1. `seq <= last`, or already buffered: ignore (duplicate).
2. `seq == last + 1`: apply, then drain any buffered balls that now follow.
3. `seq > last + 1`: buffer. If no replay is in flight, request one from `last`. A gap found during an in-flight replay is covered by that replay, and `replay_done` requests another if the gap remains.

Recovery is bounded. Retryable errors back off (0.5 s, 1 s, 2 s, 4 s, 8 s). After 5 attempts without progress the client recovers over REST (`GET /matches/:id/balls?since=<lastSeq>`). If that also fails it retries every 15 s, and the feed is never left frozen. A 10 s watchdog treats a silent replay as a timeout.

## Chat recovery
Chat is not part of the socket replay. On every reconnect the client fetches `GET /matches/:id/chat?after=<newest message id it holds>` and pages while `hasMore` is true. See `docs/api.md`.

## Scaling
With `REDIS_URL`, the Socket.IO Redis adapter forwards each emit to every instance. Only the instance that committed a delivery emits it, so each fan receives it once. Clients still deduplicate by `seq`, because a replay can overlap live delivery.
