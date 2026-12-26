import { useCallback, useEffect, useState } from 'react';
import { Lock, Target } from 'lucide-react';
import api, { errorMessage } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

const LABEL = { '0-5': '0–5 runs', '6-10': '6–10 runs', '11+': '11+ runs' };

export default function PredictionPanel({ matchId, tick }) {
  const { user } = useAuth();
  const [state, setState] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get(`/matches/${matchId}/predictions/state`).then((r) => setState(r.data)).catch(() => {});
  }, [matchId]);

  useEffect(() => { load(); }, [load, tick]);

  async function submit(bucket) {
    setBusy(true);
    setNotice(null);
    try {
      await api.post(`/matches/${matchId}/predictions`, { innings: state.innings, over: state.overNumber, bucket });
      setNotice({ ok: true, text: `Locked in ${LABEL[bucket]} for over ${state.overNumber}.` });
      load();
    } catch (err) {
      setNotice({ ok: false, text: errorMessage(err) });
      load();
    } finally {
      setBusy(false);
    }
  }

  if (!state) return <div className="card text-sm text-slate-400">Loading predictions…</div>;
  const open = state.state === 'open' && state.overNumber;
  const mine = state.userPrediction;
  const settled = state.lastSettled;

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-bold"><Target size={18} className="text-lime" /> Over prediction</h2>
        {open && <span className="rounded-full bg-lime/15 px-2.5 py-1 text-xs font-semibold text-lime">Open</span>}
      </div>

      {open ? (
        <>
          <p className="text-sm text-slate-300">
            Runs in <span className="font-semibold">over {state.overNumber}</span> (innings {state.innings}).
          </p>
          <p className="flex items-center gap-1.5 text-xs text-slate-400"><Lock size={12} /> {state.lockMessage}</p>
          {user ? (
            mine ? (
              <p className="rounded-xl bg-white/5 p-3 text-sm">Your prediction: <span className="font-bold text-lime">{LABEL[mine.bucket]}</span> · locked</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {state.bucketOptions.map((b) => (
                  <button key={b} disabled={busy} onClick={() => submit(b)} className="btn-ghost justify-center py-3 text-sm">
                    {LABEL[b]}
                  </button>
                ))}
              </div>
            )
          ) : (
            <p className="rounded-xl bg-white/5 p-3 text-sm text-slate-300">Log in to make a prediction.</p>
          )}
        </>
      ) : (
        <p className="text-sm text-slate-400">No over is open for predictions right now.</p>
      )}

      {notice && <p className={`text-sm ${notice.ok ? 'text-lime' : 'text-red-300'}`}>{notice.text}</p>}

      {settled && (
        <div className="rounded-xl border border-white/10 bg-ink/50 p-3 text-sm">
          <p className="label mb-1">Last completed over</p>
          <p>Over {settled.overNumber} produced <span className="font-bold">{settled.total}</span> runs ({LABEL[settled.bucket]}).</p>
          {settled.userBucket && (
            <p className="mt-1">
              You predicted {LABEL[settled.userBucket]} · {settled.userPoints ?? 0} points awarded
            </p>
          )}
        </div>
      )}
    </div>
  );
}
