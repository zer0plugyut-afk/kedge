const HREF = "https://www.coingecko.com/en/api?utm_source=kedge&utm_medium=referral";

/**
 * Official CoinGecko lockup (symbol + wordmark) from the Brand Kit.
 * Light: CG-Lockup-2 (colour gecko, #0D1217 wordmark). Dark: CG-Lockup (colour gecko, white wordmark).
 * Tight SVGs, no padded preview frame. The mark is not recolored. Linked per the attribution guide.
 */
export function CoinGeckoMark({ text = "Data provided by", className = "" }: { text?: string; className?: string }) {
  return (
    <a href={HREF} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-2 no-underline ${className}`}>
      {text ? <span className="text-[12.5px] leading-none text-muted">{text}</span> : null}
      <img src="/brand/coingecko-lockup-light.svg" alt="CoinGecko" className="block h-5 w-auto shrink-0 object-contain object-left dark:hidden" />
      <img src="/brand/coingecko-lockup-dark.svg" alt="CoinGecko" className="hidden h-5 w-auto shrink-0 object-contain object-left dark:block" />
    </a>
  );
}
