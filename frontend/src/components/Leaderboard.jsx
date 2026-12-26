import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import api from '../services/api.js';

export default function Leaderboard({ matchId, tick }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get(`/matches/${matchId}/leaderboard`).then((r) => setData(r.data)).catch(() => {});
  }, [matchId, tick]);

  return (
    <div className="card">
      <h2 className="mb-3 flex items-center gap-2 font-bold"><Trophy size={18} className="text-lime" /> Leaderboard</h2>
      {!data ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : data.entries.length === 0 ? (
        <p className="text-sm text-slate-400">No scored predictions yet. Scores appear after each over.</p>
      ) : (
        <>
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-slate-500">
              <tr><th className="py-1">#</th><th>Fan</th><th className="text-right">Pts</th><th className="text-right">Exact</th></tr>
            </thead>
            <tbody>
              {data.entries.slice(0, 10).map((e) => (
                <tr key={e.userId} className={`border-t border-white/5 ${data.me?.userId === e.userId ? 'bg-lime/10' : ''}`}>
                  <td className="py-2 font-semibold">{e.rank}</td>
                  <td>{e.name}</td>
                  <td className="text-right font-bold tabular-nums">{e.points}</td>
                  <td className="text-right tabular-nums text-slate-400">{e.correct}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.me && (
            <p className="mt-3 text-sm text-lime">You are #{data.me.rank} with {data.me.points} points.</p>
          )}
        </>
      )}
    </div>
  );
}
