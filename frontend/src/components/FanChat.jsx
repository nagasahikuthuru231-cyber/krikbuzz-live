import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send } from 'lucide-react';
import api, { errorMessage } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function FanChat({ matchId, messages }) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [messages.length]);

  async function send(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    setError(null);
    try {
      await api.post(`/matches/${matchId}/chat`, { text });
      setText('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="card flex flex-col">
      <h2 className="mb-3 flex items-center gap-2 font-bold"><MessageCircle size={18} className="text-lime" /> Fan chat</h2>
      <div className="max-h-72 min-h-40 space-y-2 overflow-y-auto pr-1">
        {messages.length === 0 && <p className="text-sm text-slate-400">No messages yet. Start the conversation.</p>}
        {messages.map((m) => (
          <div key={m.id} className="rounded-xl bg-white/5 px-3 py-2">
            <p className="text-xs">
              <span className="font-semibold text-lime">{m.displayName}</span>
              <span className="ml-2 text-slate-500">{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </p>
            <p className="text-sm">{m.text}</p>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {user ? (
        <form onSubmit={send} className="mt-3 flex gap-2">
          <input className="input" value={text} maxLength={280} onChange={(e) => setText(e.target.value)} placeholder="Say something about the match…" aria-label="Chat message" />
          <button className="btn-primary px-3" disabled={sending || !text.trim()} aria-label="Send"><Send size={16} /></button>
        </form>
      ) : (
        <p className="mt-3 text-sm text-slate-400">Log in to join the chat.</p>
      )}
      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
    </div>
  );
}
