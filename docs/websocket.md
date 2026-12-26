# Realtime (Socket.IO at /ws)

Connect with the handshake query: `/ws?matchId=demo&since=<lastSeq>`. The client joins the match room, then the server replays every delivery with `seq > since` in ascending order and sends `replay_done`.

## Server → client events
| Event | Payload |
|---|---|
| `ball` | Delivery DTO: `type:"ball"`, `seq`, `matchId`, `innings`, `over`, `ball`, `batter`, `bowler`, `runs`, `extras`, `extraType`, `legal`, `wicket`, `wicketType`, `score`, `wickets`, `legalBalls`, `overs`, `timestamp`, `commentary`, `nextBatter`, `nextBowler` |
| `commentary` | `{ seq, text }`, sent after the ball, once AI or the fallback has produced it |
| `match_state` | `{ status, currentInnings, target, teamA, teamB }` on innings changes |
| `chat` | Chat message DTO |
| `replay_done` | `{ matchId, lastSeq }` |
| `error_event` | `{ message }` |

## Client → server
| Event | Payload | Effect |
|---|---|---|
| `replay` | `{ matchId, since }` | Re-sends missed deliveries. Used on connect, reconnect and gap detection |

## Client ordering rules
1. `seq <= last`: ignore (duplicate).
2. `seq == last + 1`: apply.
3. `seq > last + 1`: buffer, then request a replay from `last`.

These rules guarantee no gaps and no duplicates, even when live events overlap a replay.

## Scaling
With `REDIS_URL`, the Socket.IO Redis adapter forwards each emit to every instance. Only the instance that committed a delivery emits it, so each fan receives it once.
