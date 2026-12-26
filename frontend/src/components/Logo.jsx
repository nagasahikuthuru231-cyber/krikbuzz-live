export default function Logo({ compact = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg width="34" height="34" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="18" fill="#16a34a" />
        <path d="M12 28 L23 11" stroke="#bef264" strokeWidth="4" strokeLinecap="round" />
        <circle cx="27" cy="13" r="3.2" fill="#bef264" />
      </svg>
      {!compact && (
        <span className="text-lg font-extrabold tracking-tight">
          Krik<span className="text-lime">buzz</span> <span className="text-slate-400 font-semibold">Live</span>
        </span>
      )}
    </div>
  );
}
