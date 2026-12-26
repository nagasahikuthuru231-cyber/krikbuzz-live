import { ballLabel, ballTone, formatOvers, initials, runRate } from '../utils/format.js';

const CHIP = {
  wicket: 'bg-red-500 text-white',
  six: 'bg-lime text-ink',
  four: 'bg-pitch text-white',
  extra: 'bg-amber-400 text-ink',
  normal: 'bg-white/10 text-slate-200',
};

export default function Scoreboard({ matchState, lastBall, recent, status }) {
  const m = matchState ?? {};
  const battingTeam = m.currentInnings % 2 === 0 ? m.teamB : m.teamA;
  const bowlingTeam = m.currentInnings % 2 === 0 ? m.teamA : m.teamB;
  const live = Boolean(lastBall) && lastBall.innings === m.currentInnings;
  const runs = live ? lastBall.score : 0;
  const wickets = live ? lastBall.wickets : 0;
  const legal = live ? lastBall.legalBalls : 0;
  const onBreak = m.status === 'break';
  const target = m.status === 'live' ? m.target : null;
  const batter = live && !onBreak ? lastBall.nextBatter : '—';
  const bowler = live && !onBreak ? lastBall.nextBowler : '—';

  return (
    <div className="card relative overflow-hidden">
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-pitch/20 via-transparent to-transparent" />
      <div className="flex items-center justify-between">
        <span className="label">{onBreak ? 'Innings break' : `Innings ${m.currentInnings ?? 1} · in progress`}</span>
        <span className="text-xs text-slate-400">{status === 'reconnecting' ? 'Showing last known score' : 'Demo match'}</span>
      </div>

      <div className="mt-3 flex items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          <Badge name={battingTeam} />
          <div>
            <p className="text-sm text-slate-400">{battingTeam}</p>
            <p className="text-4xl font-black tabular-nums sm:text-5xl">
              {runs}<span className="text-slate-400">/{wickets}</span>
            </p>
          </div>
        </div>
        <div className="text-right text-sm">
          <p className="text-slate-400">Overs <span className="font-semibold text-slate-100">{formatOvers(legal)}</span> / 20</p>
          <p className="text-slate-400">CRR <span className="font-semibold text-lime">{runRate(runs, legal)}</span></p>
        </div>
      </div>

      {target != null && (
        <div className="mt-4 rounded-xl border border-lime/30 bg-lime/10 px-3 py-2 text-sm">
          Target <span className="font-bold text-lime">{target}</span> · needs{' '}
          <span className="font-bold">{Math.max(0, target - runs)}</span> from{' '}
          <span className="font-bold">{Math.max(0, 120 - legal)}</span> balls
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <Player label="Batting" name={batter} team={battingTeam} />
        <Player label="Bowling" name={bowler} team={bowlingTeam} />
      </div>

      {recent?.length > 0 && (
        <div className="mt-4">
          <p className="label mb-2">Recent deliveries</p>
          <div className="flex flex-wrap gap-1.5">
            {recent.map((b) => (
              <span key={b.seq} title={`${b.batter} vs ${b.bowler}`} className={`min-w-8 rounded-lg px-2 py-1 text-center text-xs font-bold ${CHIP[ballTone(b)]}`}>
                {ballLabel(b)}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Badge({ name }) {
  return (
    <div className="grid h-12 w-12 place-items-center rounded-xl bg-pitch text-sm font-black text-white shadow-inner">
      {initials(name)}
    </div>
  );
}

function Player({ label, name, team }) {
  return (
    <div className="rounded-xl border border-white/10 bg-ink/50 p-3">
      <p className="label">{label}</p>
      <p className="mt-1 font-semibold">{name}</p>
      <p className="text-xs text-slate-500">{team}</p>
    </div>
  );
}
