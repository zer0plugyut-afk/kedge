/**
 * Kedge's mark: a kedge anchor (the small anchor sailors row out to haul a ship off the rocks) whose arms end in a
 * rising line, with the amber ring as the guard's trigger. Ink tile, paper glyph, so it flips with the theme.
 */
export function Mark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" className="fill-ink" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" className="stroke-paper">
        <path d="M16 11.2V25.5" />
        <path d="M11.5 14.5h9" />
        <path d="M7.5 19.5c.6 4 4.2 6.2 8.5 6.2s7.9-2.2 8.5-6.2" />
        <path d="M5.8 21.2l1.7-1.9 2.1 1.4M26.2 21.2l-1.7-1.9-2.1 1.4" />
      </g>
      <circle cx="16" cy="8" r="2.9" fill="none" stroke="#ffb020" strokeWidth="2.2" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-extrabold leading-none tracking-[-0.06em] ${className}`}>Kedge</span>;
}

export function Brand({ size = 30, text = "text-[24px]" }: { size?: number; text?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Mark size={size} />
      <Wordmark className={text} />
    </span>
  );
}
