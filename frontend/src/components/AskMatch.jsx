import { useState } from 'react';
import { Bot, Sparkles } from 'lucide-react';
import api, { errorMessage } from '../services/api.js';

const SAMPLES = ['Who is the top scorer?', 'What is the current run rate?', 'How many wickets have fallen?', 'Who is bowling?'];

export default function AskMatch({ matchId }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);
  const [loading, setLoading] = useState(false);

  async function ask(q) {
    if (!q.trim()) return;
    setLoading(true);
    setAnswer(null);
    try {
      const r = await api.post(`/matches/${matchId}/ask`, { question: q });
      setAnswer({ q, text: r.data.answer, source: r.data.source });
    } catch (err) {
      setAnswer({ q, text: errorMessage(err), error: true });
    } finally {
      setLoading(false);
      setQuestion('');
    }
  }

  return (
    <div className="card">
      <h2 className="mb-3 flex items-center gap-2 font-bold"><Sparkles size={18} className="text-lime" /> Ask the match</h2>
      <form onSubmit={(e) => { e.preventDefault(); ask(question); }} className="flex gap-2">
        <input className="input" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask about the score, wickets, run rate…" aria-label="Question" maxLength={300} />
        <button className="btn-lime px-4" disabled={loading || !question.trim()}>{loading ? '…' : 'Ask'}</button>
      </form>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {SAMPLES.map((s) => (
          <button key={s} onClick={() => ask(s)} disabled={loading} className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/5">
            {s}
          </button>
        ))}
      </div>
      {answer && (
        <div className={`mt-4 rounded-xl border p-3 text-sm ${answer.error ? 'border-red-500/30 text-red-300' : 'border-white/10 bg-ink/50'}`}>
          <p className="label mb-1">{answer.q}</p>
          <p className="flex gap-2"><Bot size={16} className="mt-0.5 shrink-0 text-lime" />{answer.text}</p>
          {answer.source && <p className="mt-2 text-xs text-slate-500">Source: {answer.source === 'database' ? 'match database' : answer.source === 'llm' ? 'AI, grounded in match data' : 'match rules'}</p>}
        </div>
      )}
    </div>
  );
}
