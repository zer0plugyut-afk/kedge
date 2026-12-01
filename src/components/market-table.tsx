"use client";

import { useMarkets } from "@/lib/api";
import { compactUsd, pct, price } from "@/lib/format";
import { Pill } from "./kit";

/** Every guarded market's live CoinGecko signals. Scrolls sideways on small screens instead of squeezing. */
export function MarketTable() {
  const m = useMarkets();
  return (
    <div className="scrollbar-none -mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[760px] text-[13px]">
        <thead>
          <tr className="text-left text-[12px] text-muted">
            <th className="pb-2 font-normal">Market</th>
            <th className="pb-2 text-right font-normal">Price</th>
            <th className="pb-2 text-right font-normal">24h</th>
            <th className="pb-2 text-right font-normal">σ 1h</th>
            <th className="pb-2 text-right font-normal">DEX gap</th>
            <th className="pb-2 text-right font-normal">Pool depth</th>
            <th className="pb-2 text-right font-normal">Funding / h</th>
            <th className="pb-2 text-right font-normal">Maint.</th>
          </tr>
        </thead>
        <tbody>
          {(m.data ?? []).map((r) => {
            const s = r.signals;
            return (
              <tr key={r.id} className="border-t border-ink/[0.05]">
                <td className="py-2.5">
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />
                    <span>{r.id}</span>
                    {r.longTail ? <Pill tone="warn">long tail</Pill> : null}
                  </span>
                </td>
                <td className="py-2.5 text-right tabular-nums">{price(s?.price)}</td>
                <td className={`py-2.5 text-right tabular-nums ${(s?.change24h ?? 0) >= 0 ? "text-up" : "text-down"}`}>{pct(s?.change24h, 2, true)}</td>
                <td className="py-2.5 text-right tabular-nums">{pct(s?.vol1hPct, 2)}</td>
                <td className="py-2.5 text-right tabular-nums">{pct(s?.dexGapPct, 2, true)}</td>
                <td className="py-2.5 text-right tabular-nums">
                  {s?.liquidity ? (
                    <span title={s.liquidity.note}>
                      {compactUsd(s.liquidity.depthUsd)} <span className="text-muted">· {s.liquidity.grade}</span>
                    </span>
                  ) : s?.pools.length ? (
                    compactUsd(s.pools.reduce((a, p) => a + p.reserveUsd, 0))
                  ) : (
                    "–"
                  )}
                </td>
                <td className="py-2.5 text-right tabular-nums">{s?.fundingRatePct === null || s?.fundingRatePct === undefined ? "–" : `${s.fundingRatePct.toFixed(3)}%`}</td>
                <td className="py-2.5 text-right tabular-nums" title={s?.marginSource}>{pct((s?.mmr ?? 0) * 100, 2)}</td>
              </tr>
            );
          })}
          {m.isLoading &&
            Array.from({ length: 6 }, (_, i) => (
              <tr key={i} className="border-t border-ink/[0.05]">
                <td colSpan={8} className="py-3">
                  <div className="h-4 animate-pulse rounded bg-ink/[0.04]" />
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
