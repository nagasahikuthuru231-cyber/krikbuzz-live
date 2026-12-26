import { useMemo } from 'react';
import { ballLabel, ballTone } from '../utils/format.js';

const ROW = {
  wicket: 'border-red-500/50 bg-red-500/10',
  six: 'border-lime/50 bg-lime/10',
  four: 'border-pitch/60 bg-pitch/10',
  extra: 'border-amber-400/30 bg-amber-400/5',
  normal: 'border-white/5 bg-white/[0.02]',
};

export default function BallFeed({ balls }) {
  // Maiden detection: a completed over with zero total runs (extras included).
  const overTotals = useMemo(() => {
    const totals = {};
    for (const b of balls) {
      const k = `${b.innings}-${b.over}`;
      totals[k] = (totals[k] ?? 0) + b.runs + b.extras;
    }
    return totals;
  }, [balls]);

  const rows = useMemo(() => [...balls].reverse().slice(0, 60), [balls]);

  return (
    <div className="card">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-bold">Ball by ball</h2>
        <span className="text-xs text-slate-400">{balls.length} deliveries</span>
      </div>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-400">Waiting for the first delivery…</p>
      ) : (
        <ul className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
          {rows.map((b) => {
            const tone = ballTone(b);
            const maiden = b.legal && b.legalBalls % 6 === 0 && overTotals[`${b.innings}-${b.over}`] === 0;
            return (
              <li key={b.seq} className={`rounded-xl border p-3 ${ROW[tone]}`}>
                <div className="flex items-start gap-3">
                  <span className="grid h-9 min-w-9 place-items-center rounded-lg bg-ink px-2 text-sm font-black">{ballLabel(b)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <span className="font-semibold">{b.over}.{b.ball}</span>{' '}
                      <span className="text-slate-300">{b.bowler} to {b.batter}</span>
                    </p>
                    {b.wicket && <p className="text-xs font-semibold text-red-300">WICKET · {b.wicketType}</p>}
                    {maiden && <p className="text-xs font-semibold text-lime">Maiden over</p>}
                    {b.commentary && <p className="mt-1 text-sm italic text-slate-300">{b.commentary}</p>}
                  </div>
                  <span className="shrink-0 text-xs tabular-nums text-slate-400">{b.score}/{b.wickets}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
