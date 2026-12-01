"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { PageHead } from "@/components/page-head";
import { Pill, SectionCard, Stat } from "@/components/kit";
import { api } from "@/lib/api";
import { CoinGeckoMark } from "@/components/coingecko-mark";
import { PhoenixLink } from "@/components/venue-mark";
import { ago, compactUsd, num, pct, price } from "@/lib/format";

type StatRow = { family: string; originCalls: number; cacheHits: number; lastAt: number; lastMs: number; lastOk: boolean; lastStatus: number; lastPath: string; ttlMs: number };
type Endpoint = { family: string; path: string; usedFor: string; drives: string; stats: StatRow | null };
type Live = { market: string; coingeckoId: string; price: number | null; change24h: number | null; vol1hPct: number | null; liquidity: { grade: string; depthUsd: number; multiplier: number; note: string } | null; dexGapPct: number | null; fundingRatePct: number | null; openInterestUsd: number | null; tradeFlow: { netUsd: number; buyUsd: number; sellUsd: number; trades: number; windowMin: number } | null; leadPool: { dex: string; name: string; reserveUsd: number } | null };
type Payload = { attribution: string; base: string; auth: string; websocket: string; originCalls: number; cacheHits: number; bootAt: number; endpoints: Endpoint[]; live: Live[] };

export default function CoinGeckoDataPage() {
  const q = useQuery({ queryKey: ["coingecko"], queryFn: () => api<Payload>("/api/coingecko"), refetchInterval: 20_000 });
  const d = q.data;
  return (
    <>
      <PageHead
        title="Powered by CoinGecko"
        sub="Every decision the keeper makes is driven by CoinGecko data: price, volatility, Orca / Meteora / Raydium pools and trades, OHLC history, and Phoenix funding (Phoenix is a Solana perp DEX; Kedge watches it read-only). This page is the live map of which endpoint feeds which number. The browser never calls CoinGecko; the server uses the Pro API with an Analyst key."
      />
      <p className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-muted">
        <CoinGeckoMark text="Powered by CoinGecko API" />
        <span>· funding from <PhoenixLink /></span>
        <Link href="/llms.txt" className="underline">llms.txt</Link>
      </p>
      <div className="mb-5 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat label="Origin calls" value={d ? num(d.originCalls, 0) : "…"} sub="against the Pro API since boot" icon="pulse" />
        <Stat label="Served from cache" value={d ? num(d.cacheHits, 0) : "…"} sub="one read, many viewers" icon="stack" />
        <Stat label="Endpoints in use" value={d ? String(d.endpoints.length) : "…"} sub="no unused calls" icon="list" />
        <Stat label="Auth" value="Pro key" sub="x-cg-pro-api-key · not exposed" icon="key" />
      </div>

      <SectionCard title="Which endpoint feeds which decision" icon="pulse" className="mb-5">
        <div className="scrollbar-none -mx-1 overflow-x-auto px-1">
          <table className="w-full min-w-[760px] text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-muted">
                <th className="pb-2 font-normal">Endpoint</th>
                <th className="pb-2 font-normal">Used for</th>
                <th className="pb-2 font-normal">Drives</th>
                <th className="pb-2 text-right font-normal">Calls / cache</th>
                <th className="pb-2 text-right font-normal">Last</th>
              </tr>
            </thead>
            <tbody>
              {(d?.endpoints ?? []).map((e) => (
                <tr key={e.family} className="border-t border-ink/[0.05] align-top">
                  <td className="min-w-[16rem] py-3 pr-3">
                    <EndpointPath path={e.path} />
                    {e.stats && !e.stats.lastOk && <div className="mt-1 text-[12px] text-down">last call {e.stats.lastStatus}</div>}
                  </td>
                  <td className="py-3 pr-3 text-ink/75">{e.usedFor}</td>
                  <td className="py-3 pr-3 text-ink/75">{e.drives}</td>
                  <td className="py-3 text-right tabular-nums">{e.stats ? `${e.stats.originCalls} / ${e.stats.cacheHits}` : "—"}</td>
                  <td className="py-3 text-right text-muted tabular-nums">{e.stats?.lastAt ? `${e.stats.lastMs} ms · ${ago(e.stats.lastAt)}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {d && <p className="mt-3 text-[12.5px] leading-5 text-muted">{d.websocket}</p>}
      </SectionCard>

      <SectionCard title="Live numbers, this cycle" icon="live">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(d?.live ?? Array.from({ length: 8 }, () => null)).map((m, i) =>
            m ? (
              <div key={m.market} className="rounded-2xl bg-well px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] tracking-[-0.02em]">{m.market}</span>
                  <span className={`text-[12.5px] tabular-nums ${(m.change24h ?? 0) < 0 ? "text-down" : "text-up"}`}>{pct(m.change24h, 1, true)}</span>
                </div>
                <div className="mt-1 text-[22px] tabular-nums tracking-[-0.03em]">{price(m.price)}</div>
                <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[11.5px]">
                  <dt className="text-muted">1h vol (σ)</dt>
                  <dd className="text-right tabular-nums">{m.vol1hPct != null ? pct(m.vol1hPct) : "—"}</dd>
                  <dt className="text-muted">Depth</dt>
                  <dd className="text-right tabular-nums">
                    {m.liquidity ? compactUsd(m.liquidity.depthUsd) : "—"}
                    {m.liquidity && <span className="ml-1">{m.liquidity.grade} ×{m.liquidity.multiplier}</span>}
                  </dd>
                  <dt className="text-muted">Funding / h</dt>
                  <dd className="text-right tabular-nums">{m.fundingRatePct != null ? pct(m.fundingRatePct, 4) : "—"}</dd>
                  <dt className="text-muted">15m pool flow</dt>
                  <dd className={`text-right tabular-nums ${(m.tradeFlow?.netUsd ?? 0) < 0 ? "text-down" : ""}`}>{m.tradeFlow ? compactUsd(m.tradeFlow.netUsd) : "—"}</dd>
                </dl>
                {m.leadPool && <div className="mt-2 truncate text-[11px] text-muted">{m.leadPool.dex} · {m.leadPool.name}</div>}
                <div className="mt-0.5 truncate font-mono text-[10.5px] text-muted">{m.coingeckoId}</div>
              </div>
            ) : (
              <div key={i} className="h-40 animate-pulse rounded-2xl bg-well" />
            ),
          )}
        </div>
      </SectionCard>

      <div className="mt-5 flex flex-wrap items-center gap-2 text-[13px]">
        <Pill icon="plug">GET /api/coingecko</Pill>
        <Link href="/api/coingecko/signals?market=FARTCOIN" className="text-sky-ink hover:underline">/api/coingecko/signals</Link>
        <Link href="/api/coingecko/ohlc?market=SOL&days=max" className="text-sky-ink hover:underline">/api/coingecko/ohlc?days=max</Link>
        <Link href="/api/coingecko/trades?market=FARTCOIN" className="text-sky-ink hover:underline">/api/coingecko/trades</Link>
        <span className="text-muted">Agents: see <Link href="/llms.txt" className="underline">llms.txt</Link>.</span>
      </div>
    </>
  );
}

/** Monospace path that wraps at / or ?, never mid-token. Full path in the tooltip. */
function EndpointPath({ path }: { path: string }) {
  const parts = path.split(/([/?])/);
  return (
    <code title={path} className="inline-block max-w-full rounded bg-well px-1.5 py-0.5 font-mono text-[11.5px] leading-[16px] break-normal whitespace-normal">
      {parts.map((part, i) => (part === "/" || part === "?" ? <span key={i}>{part}<wbr /></span> : <span key={i}>{part}</span>))}
    </code>
  );
}
