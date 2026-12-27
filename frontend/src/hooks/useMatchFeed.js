import { useEffect, useState } from 'react';
import { createMatchSocket } from '../services/socket.js';
import { createFeedSync } from '../services/feedSync.js';
import { attachFeed } from '../services/feedClient.js';
import api from '../services/api.js';

// Renders at most one update per frame-sized interval, so a burst of replayed balls costs one render.
const FLUSH_MS = 16;

// Owns the realtime feed for one match. The protocol lives in feedSync (state) and feedClient (wiring).
export function useMatchFeed(matchId) {
  const [feed, setFeed] = useState({ balls: [], version: 0, lastSeq: 0 });
  const [status, setStatus] = useState('connecting');
  const [matchState, setMatchState] = useState(null);
  const [chat, setChat] = useState([]);

  useEffect(() => {
    let active = true;
    let frame = null;
    const sync = createFeedSync();

    setFeed({ balls: [], version: 0, lastSeq: 0 });
    setStatus('connecting');
    setMatchState(null);
    setChat([]);

    const flush = () => {
      frame = null;
      if (active) setFeed(sync.snapshot());
    };
    const scheduleFlush = () => {
      if (frame === null) frame = setTimeout(flush, FLUSH_MS);
    };

    const socket = createMatchSocket(matchId, () => sync.getLastSeq());
    const detach = attachFeed({
      socket,
      matchId,
      sync,
      api,
      onChange: scheduleFlush,
      onStatus: (s) => active && setStatus(s),
      onScoreboard: (data) => active && setMatchState((prev) => ({ ...prev, ...data.match, innings: data.innings })),
      onMatchState: (s) => active && setMatchState((prev) => ({ ...prev, ...s })),
      onChat: (list) => active && setChat(list),
    });

    return () => {
      active = false;
      detach();
      socket.disconnect();
      if (frame !== null) clearTimeout(frame);
    };
  }, [matchId]);

  return { balls: feed.balls, status, matchState, chat, setChat, tick: feed.version, lastSeq: feed.lastSeq };
}
