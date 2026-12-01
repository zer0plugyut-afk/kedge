"use client";

import Link from "next/link";
import { CoinGeckoMark } from "./coingecko-mark";
import { Icon } from "./ui/icons";
import { useMarkets } from "@/lib/api";
import { compactUsd, pct, price } from "@/lib/format";
import type { MarketRow } from "@/lib/types";

const STEPS: { endpoint: string; title: string; into: string; read: (m: MarketRow) => string }[] = [
  { endpoint: "/simple/price", title: "Aggregate price", into: "Equity, health, distance to liquidation", read: (m) => m.signals ? price(m.signals.price) : "…" },
  { endpoint: "/onchain/.../pools", title: "DEX pool prices & depth", into: "Liquidity grade, σ multiplier, aggregate vs Orca / Meteora / Raydium, cross-pool gap", read: (m) => {
    const s = m.signals;
    if (!s) return "…";
    const gap = s.dexGapPct != null ? `${s.dexGapPct >= 0 ? "+" : ""}${s.dexGapPct.toFixed(2)}% vs aggregate` : "no lead pool";
    const cross = s.dexGapCrossPct != null ? ` · pools disagree ${s.dexGapCrossPct.toFixed(2)}%` : "";
    const depth = s.liquidity ? `${compactUsd(s.liquidity.depthUsd)} depth, grade ${s.liquidity.grade}` : "majors: no long-tail grade";
    return `${depth} · ${gap}${cross}`;
  } },
  { endpoint: "/onchain/.../trades", title: "15-minute trade flow", into: "A net sell ≥ 3% of the lead pool reserve bumps σ", read: (m) => {
    const f = m.signals?.tradeFlow;
    if (!f) return "No lead-pool trades in this window";
    return `net ${compactUsd(f.netUsd)} over ${f.windowMin}m · ${f.trades} trades`;
  } },
  { endpoint: "/coins/{id}/market_chart", title: "OHLC-history volatility", into: "σ per √minute, blended with the last 30 minutes, then scaled by liquidity and gaps", read: (m) => m.signals?.vol1hPct != null ? `${pct(m.signals.vol1hPct, 2)} implied 1h move` : "…" },
  { endpoint: "/derivatives/exchanges/phoenix", title: "Funding & open interest", into: "Funding cost per day on the position", read: (m) => {
    const s = m.signals;
    if (!s) return "…";
    const fr = s.fundingRatePct != null ? `${s.fundingRatePct.toFixed(4)}% / interval` : "no ticker";
    const oi = s.openInterestUsd != null ? ` · OI ${compactUsd(s.openInterestUsd)}` : "";
    return fr + oi;
  } },
];

/** Landing section: every CoinGecko signal named, with live numbers, flowing into decide(). */
export function MarketRead({ marketId = "FARTCOIN" }: { marketId?: string }) {
  const markets = useMarkets();
  const m = (markets.data ?? []).find((x) => x.id === marketId) ?? (markets.data ?? [])[0];
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <CoinGeckoMark text="Data provided by" />
        <Link href="/app/data" className="text-[13px] text-muted underline decoration-ink/25 underline-offset-[3px] hover:text-ink">Live endpoint map</Link>
      </div>
      <p className="mb-5 max-w-[72ch] text-[15px] leading-[22px] text-ink/75">
        This is not just a price read. CoinGecko's aggregate USD price is compared with each Orca, Meteora and Raydium pool from the onchain endpoints; pool depth and 15-minute trade flow scale volatility from OHLC history; Phoenix funding is added as a carrying cost. Every number below is from this cycle and feeds <span className="font-mono text-[13px]">decide()</span>.
      </p>
      <div className="mb-5 overflow-x-auto">
        <ol className="flex min-w-[720px] items-stretch gap-2">
          {STEPS.map((s, i) => (
            <li key={s.endpoint} className="flex min-w-0 flex-1 items-stretch gap-2">
              <div className="panel flex-1 rounded-[20px] p-3.5">
                <div className="text-[11px] font-mono text-muted">{s.endpoint}</div>
                <div className="mt-1 text-[14.5px] tracking-[-0.02em]">{s.title}</div>
                <div className="mt-1 text-[12.5px] leading-[17px] tabular-nums text-ink/80">{m ? s.read(m) : "Loading…"}</div>
                <div className="mt-2 text-[11.5px] leading-4 text-muted">→ {s.into}</div>
              </div>
              {i < STEPS.length - 1 && <span className="hidden shrink-0 self-center text-ink/30 sm:block"><Icon name="arrow-right" size={16} /></span>}
            </li>
          ))}
          <li className="flex w-[9.5rem] shrink-0 items-center">
            <div className="rounded-[20px] bg-ink px-4 py-3 text-on-ink">
              <div className="text-[11px] font-mono opacity-70">decide()</div>
              <div className="mt-1 text-[15px]">hold / warn / top up</div>
              <div className="mt-1 text-[11.5px] opacity-70">Odds, health, caps</div>
            </div>
          </li>
        </ol>
      </div>
      {m?.signals?.dexGap?.pools?.length ? (
        <div className="panel rounded-[22px] p-4">
          <div className="mb-2 text-[14px]">{m.id}: CoinGecko aggregate {price(m.signals.price)} vs individual DEX pools</div>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-muted">
                <th className="pb-1.5 font-normal">Pool</th>
                <th className="pb-1.5 text-right font-normal">Price</th>
                <th className="pb-1.5 text-right font-normal">vs aggregate</th>
                <th className="pb-1.5 text-right font-normal">Depth</th>
              </tr>
            </thead>
            <tbody>
              {m.signals.dexGap.pools.slice(0, 6).map((p) => (
                <tr key={p.address} className="border-t border-ink/[0.05]">
                  <td className="py-1.5">{p.dex} · {p.name}</td>
                  <td className="py-1.5 text-right tabular-nums">{price(p.priceUsd)}</td>
                  <td className="py-1.5 text-right tabular-nums">{p.vsAggregatePct != null ? `${p.vsAggregatePct >= 0 ? "+" : ""}${p.vsAggregatePct.toFixed(2)}%` : "–"}</td>
                  <td className="py-1.5 text-right tabular-nums">{compactUsd(p.reserveUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[12px] text-muted">
            Cross-pool divergence{m.signals.dexGapCrossPct != null ? `: ${m.signals.dexGapCrossPct.toFixed(2)}%` : " needs at least two priced pools"}.
            A gap of 1% across pools, or 1.5% versus the aggregate, raises the σ multiplier before liquidation odds are computed.
          </p>
        </div>
      ) : null}
    </div>
  );
}
