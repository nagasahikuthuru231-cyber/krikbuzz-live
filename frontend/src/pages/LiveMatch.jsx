import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMatchFeed } from '../hooks/useMatchFeed.js';
import Scoreboard from '../components/Scoreboard.jsx';
import BallFeed from '../components/BallFeed.jsx';
import PredictionPanel from '../components/PredictionPanel.jsx';
import Leaderboard from '../components/Leaderboard.jsx';
import FanChat from '../components/FanChat.jsx';
import AskMatch from '../components/AskMatch.jsx';
import ConnectionBadge from '../components/ConnectionBadge.jsx';

const TABS = [
  { key: 'score', label: 'Score' },
  { key: 'feed', label: 'Feed' },
  { key: 'predict', label: 'Predict' },
  { key: 'chat', label: 'Chat & Ask' },
];

export default function LiveMatch() {
  const { id = 'demo' } = useParams();
  const { balls, status, matchState, chat, setChat, tick } = useMatchFeed(id);
  const [tab, setTab] = useState('score');

  const lastBall = balls[balls.length - 1] ?? null;
  const recent = useMemo(() => balls.slice(-12), [balls]);
  const show = (key) => (tab === key ? 'block' : 'hidden') + ' lg:block';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold">{matchState?.name ?? 'Live match'}</h1>
        <ConnectionBadge status={status} />
      </div>

      <nav className="flex gap-1 rounded-xl border border-white/10 bg-panel/60 p-1 lg:hidden" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`flex-1 rounded-lg px-2 py-2 text-sm font-semibold ${tab === t.key ? 'bg-pitch text-white' : 'text-slate-400'}`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <section className={show('score')}>
            <Scoreboard matchState={matchState} lastBall={lastBall} recent={recent} status={status} />
          </section>
          <section className={show('feed')}>
            <BallFeed balls={balls} />
          </section>
        </div>
        <div className="space-y-4 lg:col-span-2">
          <section className={show('predict')}>
            <div className="space-y-4">
              <PredictionPanel matchId={id} tick={tick} />
              <Leaderboard matchId={id} tick={tick} />
            </div>
          </section>
          <section className={show('chat')}>
            <div className="space-y-4">
              <FanChat matchId={id} messages={chat} setChat={setChat} />
              <AskMatch matchId={id} />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
