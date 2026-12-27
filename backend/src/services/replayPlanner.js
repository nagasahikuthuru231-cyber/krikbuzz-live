// Pure replay planning for the realtime hub. No I/O, so the recovery rules are unit tested directly.
//
// A socket that reconnects with `since` (its last applied seq) must receive every delivery after it.
// Replay is bounded: a client that is far behind receives only the latest window and is told about
// the gap, instead of the whole match history. A client ahead of the server (for example after the
// database was reset) must resynchronise from scratch.
export const REPLAY_WINDOW = 300;

export function planReplay({ since, latestSeq, window = REPLAY_WINDOW }) {
  if (since > latestSeq) return { kind: 'resync', latestSeq };
  const from = Math.max(since, latestSeq - window);
  const gap = from > since ? { from: since, to: from } : null;
  return { kind: 'replay', from, to: latestSeq, gap };
}
