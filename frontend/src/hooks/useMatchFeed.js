import { useEffect, useRef, useState } from 'react';
import { createMatchSocket } from '../services/socket.js';
import api from '../services/api.js';

const mergeById = (a, b) => {
  const seen = new Set();
  return [...a, ...b].filter((m) => (seen.has(m.id) ? false : seen.add(m.id)));
};

// Owns the realtime feed for one match.
// Rules: drop seq <= last (duplicate); apply seq == last + 1; buffer and backfill any gap.
export function useMatchFeed(matchId) {
  const [balls, setBalls] = useState([]);
  const [status, setStatus] = useState('connecting');
  const [matchState, setMatchState] = useState(null);
  const [chat, setChat] = useState([]);
  const [tick, setTick] = useState(0);
  const lastSeqRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    lastSeqRef.current = 0;
    setBalls([]);

    const socket = createMatchSocket(matchId, 0);
    const pending = new Map();
    let replaying = false;

    const apply = (ball) => {
      lastSeqRef.current = ball.seq;
      setBalls((prev) => [...prev, ball]);
      setTick((t) => t + 1);
    };
    const drain = () => {
      let next;
      while ((next = pending.get(lastSeqRef.current + 1))) {
        pending.delete(next.seq);
        apply(next);
      }
      for (const seq of pending.keys()) if (seq <= lastSeqRef.current) pending.delete(seq);
    };
    const requestReplay = () => {
      if (replaying) return;
      replaying = true;
      socket.emit('replay', { matchId, since: lastSeqRef.current });
    };

    socket.on('connect', () => {
      setStatus('live');
      replaying = false;
      requestReplay();
    });
    socket.on('disconnect', () => setStatus('reconnecting'));
    socket.on('connect_error', () => setStatus('reconnecting'));
    socket.io.on('reconnect_attempt', () => setStatus('reconnecting'));

    socket.on('ball', (ball) => {
      if (ball.seq <= lastSeqRef.current) return;
      if (ball.seq === lastSeqRef.current + 1) {
        apply(ball);
        drain();
        return;
      }
      pending.set(ball.seq, ball);
      requestReplay();
    });
    socket.on('replay_done', () => {
      replaying = false;
      drain();
      if (pending.size) requestReplay();
    });
    socket.on('commentary', (c) =>
      setBalls((prev) => prev.map((b) => (b.seq === c.seq ? { ...b, commentary: c.text } : b))),
    );
    socket.on('match_state', (s) => setMatchState((prev) => ({ ...prev, ...s })));
    socket.on('chat', (m) => setChat((prev) => mergeById(prev, [m])));

    api.get(`/matches/${matchId}/chat`)
      .then((r) => !cancelled && setChat((prev) => mergeById(r.data.messages, prev)))
      .catch(() => {});
    api.get(`/matches/${matchId}/scoreboard`)
      .then((r) => !cancelled && setMatchState((prev) => ({ ...r.data.match, innings: r.data.innings, ...prev })))
      .catch(() => {});

    return () => {
      cancelled = true;
      socket.disconnect();
    };
  }, [matchId]);

  return { balls, status, matchState, chat, setChat, tick, lastSeq: lastSeqRef.current };
}
