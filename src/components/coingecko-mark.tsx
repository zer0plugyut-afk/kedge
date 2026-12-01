const HREF = "https://www.coingecko.com/en/api?utm_source=kedge&utm_medium=referral";

/**
 * Official CoinGecko combination mark, used wherever we credit their data.
 * Assets are from the Brand Kit (https://brand.coingecko.com/resources/brand-kit) and the combination-mark page.
 * The mark is not recolored; light and dark files are the official variants. Linked per the attribution guide.
 */
export function CoinGeckoMark({ text = "Data provided by", className = "" }: { text?: string; className?: string }) {
  return (
    <a href={HREF} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-2 no-underline ${className}`}>
      {text ? <span className="text-[12.5px] leading-none text-muted">{text}</span> : null}
      <img src="/brand/coingecko-lockup.svg" alt="CoinGecko" className="h-[18px] w-auto dark:hidden" />
      <img src="/brand/coingecko-combo-dark.png" alt="CoinGecko" className="hidden h-[18px] w-auto dark:inline" />
    </a>
  );
}
