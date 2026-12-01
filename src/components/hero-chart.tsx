/**
 * The landing illustration: a long-tail long sliding toward liquidation, Kedge topping up at the trigger, the
 * liquidation line stepping down, and where the unguarded position would have died. Pure SVG + CSS, no data.
 */
const PRICE =
  "M0,78 L20,72 L40,86 L60,80 L80,95 L100,88 L120,104 L140,111 L160,102 L180,124 L200,133 L220,127 L240,148 L260,157 L280,166 L300,180 L320,191 L340,216 L360,228 L380,236 L400,215 L420,199 L440,206 L460,182 L480,172 L500,160 L520,167 L540,151 L560,147";
const TOPUP_X = 268;

export function HeroChart() {
  const fade = (delay: number) => ({ animationDelay: `${delay}s` });
  return (
    <svg viewBox="0 0 560 300" className="h-auto w-full" role="img" aria-label="A long position falls toward its liquidation price; Kedge adds margin at the trigger and the liquidation price moves out of reach.">
      <defs>
        <linearGradient id="hc-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--color-sky)" stopOpacity="0.28" />
          <stop offset="1" stopColor="var(--color-sky)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* entry */}
      <line x1="0" x2="560" y1="78" y2="78" className="stroke-ink/25" strokeDasharray="2 5" />
      <text x="556" y="70" textAnchor="end" className="fill-muted text-[11px]">entry</text>
      {/* trigger */}
      <line x1="0" x2="560" y1="157" y2="157" stroke="#ffb020" strokeWidth="1.4" strokeDasharray="6 4" />
      <text x="556" y="150" textAnchor="end" className="fill-tail-ink text-[11px]">trigger · health 30</text>
      {/* old liquidation */}
      <line x1="0" x2={TOPUP_X} y1="214" y2="214" className="stroke-down" strokeWidth="1.6" />
      <line x1={TOPUP_X} x2="560" y1="214" y2="214" className="stroke-down/35 rise-in" strokeWidth="1.4" strokeDasharray="3 4" style={fade(1.5)} />
      <text x="6" y="230" className="fill-down text-[11px]">liquidation</text>
      {/* new liquidation */}
      <g className="rise-in" style={fade(1.5)}>
        <line x1={TOPUP_X} x2="560" y1="262" y2="262" className="stroke-down" strokeWidth="1.6" />
        <path d={`M${TOPUP_X},214 L${TOPUP_X},262`} className="stroke-down/50" strokeDasharray="2 3" />
        <text x="556" y="282" textAnchor="end" className="fill-down text-[11px]">liquidation after top-up</text>
      </g>
      {/* price */}
      <path d={`${PRICE} L560,300 L0,300 Z`} fill="url(#hc-fill)" className="rise-in" style={fade(0.9)} />
      <path d={PRICE} fill="none" className="draw-line stroke-ink" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      {/* top-up */}
      <g className="rise-in" style={fade(1.2)}>
        <circle cx={TOPUP_X} cy="161" r="11" fill="#ffb020" fillOpacity="0.18" />
        <circle cx={TOPUP_X} cy="161" r="5" fill="#ffb020" className="stroke-paper" strokeWidth="2" />
        <path d={`M${TOPUP_X},150 L${TOPUP_X + 14},134`} className="stroke-ink/25" />
        <rect x={TOPUP_X + 14} y="96" width="132" height="40" rx="10" className="fill-surface stroke-ink/10" />
        <text x={TOPUP_X + 26} y="113" className="fill-ink text-[12px]">+ 12.00 dUSDT</text>
        <text x={TOPUP_X + 26} y="128" className="fill-muted text-[10.5px]">Tidepool → Velocity · 47 s</text>
      </g>
      {/* would-be liquidation */}
      <g className="rise-in" style={fade(2.1)}>
        <path d="M333,207 l10,10 M343,207 l-10,10" className="stroke-down" strokeWidth="2.2" strokeLinecap="round" />
        <text x="352" y="196" className="fill-down text-[11px]">unguarded: liquidated</text>
      </g>
    </svg>
  );
}
