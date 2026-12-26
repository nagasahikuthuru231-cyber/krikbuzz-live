import { useEffect, useState } from 'react';
import { Play, Square, RefreshCw, Activity } from 'lucide-react';
import api, { errorMessage } from '../services/api.js';

export default function Admin() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => api.get('/admin/status').then((r) => { setStatus(r.data); setError(null); }).catch((e) => setError(errorMessage(e)));

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  async function control(action) {
    setBusy(true);
    try {
      await api.post('/matches/demo/simulate', { action });
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const row = (label, value) => (
    <div className="flex items-center justify-between border-t border-white/5 py-2 text-sm">
      <span className="text-slate-400">{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-black">Admin dashboard</h1>
        <button className="btn-ghost" onClick={load}><RefreshCw size={16} /> Refresh</button>
      </div>
      {error && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
      {!status ? <p className="text-slate-400">Loading…</p> : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card">
            <h2 className="mb-2 font-bold">Simulator</h2>
            {row('Status', status.simulator.running ? 'Running' : 'Stopped')}
            {row('Desired state', status.desired ? 'Running' : 'Stopped')}
            {row('Instance', status.simulator.instance?.slice(0, 8) ?? '—')}
            {row('Ball interval', `${status.simulator.intervalMs} ms`)}
            {row('Innings break until', status.simulator.breakUntil ? new Date(status.simulator.breakUntil).toLocaleTimeString() : '—')}
            <div className="mt-4 flex gap-2">
              <button className="btn-primary" disabled={busy || status.simulator.running} onClick={() => control('start')}><Play size={16} /> Start</button>
              <button className="btn-ghost" disabled={busy || !status.simulator.running} onClick={() => control('stop')}><Square size={16} /> Stop</button>
            </div>
          </div>
          <div className="card">
            <h2 className="mb-2 flex items-center gap-2 font-bold"><Activity size={16} className="text-lime" /> System health</h2>
            {row('Database', status.health.database)}
            {row('Redis', status.health.redis)}
            {row('AI provider', status.ai.provider)}
            {row('AI mode', status.ai.mode === 'live' ? 'Live provider' : 'Fallback (rules-based)')}
            {row('Uptime', `${status.health.uptimeSeconds}s`)}
          </div>
        </div>
      )}
    </div>
  );
}
