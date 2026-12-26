import { Wifi, WifiOff, Loader2 } from 'lucide-react';

const MAP = {
  live: { icon: Wifi, text: 'Live', cls: 'text-lime bg-lime/10 border-lime/30' },
  reconnecting: { icon: WifiOff, text: 'Reconnecting…', cls: 'text-amber-300 bg-amber-400/10 border-amber-400/30' },
  connecting: { icon: Loader2, text: 'Connecting…', cls: 'text-slate-300 bg-white/5 border-white/10' },
};

export default function ConnectionBadge({ status }) {
  const { icon: Icon, text, cls } = MAP[status] ?? MAP.connecting;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${cls}`} role="status">
      <Icon size={14} className={status === 'connecting' ? 'animate-spin' : ''} />
      {text}
    </span>
  );
}
