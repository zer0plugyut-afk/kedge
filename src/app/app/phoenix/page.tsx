"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Addr, HealthBar, Pill, SectionCard, Stat } from "@/components/kit";
import { PageHead } from "@/components/page-head";
import { inputCls } from "@/components/ui/extra";
import { Icon } from "@/components/ui/icons";
import { Button, Empty, StatusNote } from "@/components/ui/ui";
import { CoinGeckoMark } from "@/components/coingecko-mark";
import { PhoenixLink, PhoenixMark, VelocityLink } from "@/components/venue-mark";
import { api } from "@/lib/api";
import { compactUsd, pct, price, usd } from "@/lib/format";

type PhxPosition = { symbol: string; name: string; side: "long" | "short"; notional: number; entry: number; liquidationPrice: number | null; maintenance: number; coingeckoId: string | null; coingeckoPrice: number | null; distancePct: number | null };
type PhxAccount = { authority: string; subaccount: number; equity: number; maintenance: number; unrealizedPnl: number; health: number; riskState: string; riskTier: string; positions: PhxPosition[] };

const EXAMPLE = "GAWeZrGTaW76ZKCBpi4FtVvwUUiP6u8JCuxwjBumAvrV";

export default function PhoenixPage() {
  const [input, setInput] = useState(EXAMPLE);
  const [authority, setAuthority] = useState(EXAMPLE);
  const q = useQuery({ queryKey: ["phoenix", authority], queryFn: () => api<{ accounts: PhxAccount[] }>(`/api/phoenix/${authority}`), refetchInterval: 20_000 });
  return (
    <>
      <PageHead
        title="Phoenix watch"
        sub="Phoenix is a Solana perp DEX by Ellipsis Labs. It runs on mainnet only, so Kedge watches it read-only: any trader's live margin from Phoenix's public API, each market priced by CoinGecko. No keys, no signing, nothing moves. Trading and top-ups in Kedge run on Velocity devnet, not Phoenix."
      />
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <PhoenixMark />
        <a href="https://www.phoenix.trade" target="_blank" rel="noopener noreferrer" className="text-[13px] underline decoration-ink/25 underline-offset-[3px]">phoenix.trade</a>
        <span className="text-[13px] text-muted">Read-only. For trading and top-ups see <VelocityLink /> on devnet.</span>
        <CoinGeckoMark />
      </div>
      <form
        className="panel flex flex-col gap-2 rounded-[20px] p-3 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) setAuthority(input.trim());
        }}
      >
        <input className={`${inputCls} font-mono text-[13px]`} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Phoenix trader authority (Solana address)" spellCheck={false} aria-label="Trader authority" />
        <Button type="submit" variant="primary" icon="phoenix">Watch</Button>
      </form>
      <p className="mt-2 px-1 text-[12px] text-muted">The default is an active trader picked from Phoenix's public fills feed, just to show the view.</p>
      {q.error && <StatusNote tone="err" className="mt-4">{(q.error as Error).message}</StatusNote>}
      <div className="mt-5 space-y-5">
        {q.data?.accounts.length === 0 && <div className="panel rounded-[24px] p-5"><Empty title="No Phoenix account" text="This address has no Phoenix trader state." /></div>}
        {q.data?.accounts.map((a) => (
          <SectionCard key={a.subaccount} title={<span className="flex items-center gap-2">Subaccount {a.subaccount} <Pill tone={a.riskState === "healthy" ? "up" : "warn"}>{a.riskState}</Pill></span>} icon="phoenix" actions={<Addr value={a.authority} href={`https://solscan.io/account/${a.authority}`} />}>
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
              <Stat label="Portfolio value" value={usd(a.equity)} />
              <Stat label="Maintenance" value={usd(a.maintenance)} />
              <Stat label="Unrealized PnL" value={usd(a.unrealizedPnl)} tone={a.unrealizedPnl >= 0 ? "up" : "down"} />
              <div className="rounded-2xl bg-well px-4 py-3">
                <div className="text-[12.5px] text-muted">Health</div>
                <div className="mt-1 text-[20px] tabular-nums">{a.health.toFixed(1)}</div>
                <HealthBar className="mt-2" health={a.health} trigger={30} warn={50} />
              </div>
            </div>
            <div className="scrollbar-none -mx-5 mt-4 overflow-x-auto px-5">
              <table className="w-full min-w-[720px] text-[13px]">
                <thead>
                  <tr className="text-left text-[12px] text-muted">
                    <th className="pb-2 font-normal">Market</th>
                    <th className="pb-2 text-right font-normal">Notional</th>
                    <th className="pb-2 text-right font-normal">Entry</th>
                    <th className="pb-2 text-right font-normal">CoinGecko</th>
                    <th className="pb-2 text-right font-normal">Liquidation</th>
                    <th className="pb-2 text-right font-normal">Distance</th>
                  </tr>
                </thead>
                <tbody>
                  {a.positions.slice(0, 40).map((p) => (
                    <tr key={p.symbol} className="border-t border-ink/[0.05]">
                      <td className="py-2.5">
                        <span className="flex items-center gap-2">
                          {p.symbol} <Pill tone={p.side === "long" ? "up" : "down"}>{p.side}</Pill>
                        </span>
                      </td>
                      <td className="py-2.5 text-right tabular-nums">{compactUsd(p.notional)}</td>
                      <td className="py-2.5 text-right tabular-nums">{price(p.entry)}</td>
                      <td className="py-2.5 text-right tabular-nums">{p.coingeckoPrice ? price(p.coingeckoPrice) : <span className="text-muted">no id</span>}</td>
                      <td className="py-2.5 text-right tabular-nums text-down">{price(p.liquidationPrice)}</td>
                      <td className={`py-2.5 text-right tabular-nums ${p.distancePct !== null && p.distancePct < 10 ? "text-down" : ""}`}>{p.distancePct !== null && p.distancePct > 1000 ? "> 1,000%" : pct(p.distancePct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {a.positions.length > 40 && <p className="mt-2 text-[12px] text-muted">Showing the 40 largest of {a.positions.length} positions.</p>}
          </SectionCard>
        ))}
        {q.isLoading && <div className="panel h-60 animate-pulse rounded-[24px]" />}
        <div className="rounded-2xl bg-well px-4 py-3 text-[12.5px] leading-[18px] text-muted">
          <Icon name="info" size={14} className="mr-1 inline" /> Why read-only: Phoenix has no devnet, and Kedge doesn't spend mainnet funds. The same guard math (maintenance = initial margin × Phoenix's maintenance factor) margins Kedge's long-tail paper positions.
        </div>
      </div>
    </>
  );
}
