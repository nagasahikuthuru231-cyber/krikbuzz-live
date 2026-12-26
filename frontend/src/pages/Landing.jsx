import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Radio, MessageCircle, Target, Sparkles, Zap } from 'lucide-react';
import Logo from '../components/Logo.jsx';
import api from '../services/api.js';
import { formatOvers } from '../utils/format.js';

const FEATURES = [
  { icon: Zap, title: 'Ball-by-ball', text: 'Every delivery streams in live with a sequence number, so nothing is missed.' },
  { icon: Target, title: 'Over predictions', text: 'Call the runs in the next over. Exact calls earn 10 points, near calls earn 3.' },
  { icon: MessageCircle, title: 'Fan chat', text: 'Talk with the crowd in real time, with moderation that keeps it friendly.' },
  { icon: Sparkles, title: 'Ask the match', text: 'Get answers from the live match data: top scorer, run rate, last over and more.' },
];

export default function Landing() {
  const [live, setLive] = useState(null);

  useEffect(() => {
    const load = () => api.get('/matches/demo/scoreboard').then((r) => setLive(r.data)).catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="space-y-12">
      <section className="grid items-center gap-8 md:grid-cols-2">
        <div className="space-y-5">
          <Logo />
          <h1 className="text-4xl font-black leading-tight sm:text-5xl">
            Every ball, <span className="text-lime">as it happens.</span>
          </h1>
          <p className="max-w-md text-slate-300">
            Follow the match ball by ball, predict the next over, argue it out in fan chat and ask the match what you want to know.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to="/match/demo" className="btn-lime">Watch the live match</Link>
            <Link to="/signup" className="btn-ghost">Create account</Link>
            <Link to="/login" className="btn-ghost">Log in</Link>
          </div>
        </div>

        <Link to="/match/demo" className="card block transition hover:border-lime/40">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-lime"><Radio size={14} /> Live now</span>
            <span className="text-xs text-slate-400">Demo match</span>
          </div>
          <p className="mt-4 text-sm text-slate-400">{live?.match?.teamA ?? 'Mumbai Mavericks'} vs {live?.match?.teamB ?? 'Chennai Chargers'}</p>
          <p className="mt-1 text-5xl font-black tabular-nums">
            {live ? `${live.innings.runs}/${live.innings.wickets}` : '—'}
          </p>
          <p className="mt-2 text-sm text-slate-300">
            {live ? `Overs ${formatOvers(live.innings.legalBalls)} · Innings ${live.innings.number}` : 'Connecting to the scoreboard…'}
          </p>
        </Link>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <div key={title} className="card">
            <Icon className="text-lime" size={22} />
            <h3 className="mt-3 font-bold">{title}</h3>
            <p className="mt-1 text-sm text-slate-400">{text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
