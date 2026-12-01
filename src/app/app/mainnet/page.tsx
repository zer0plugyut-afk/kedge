"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Addr, HealthBar, Pill, SectionCard, Stat } from "@/components/kit";
import { PageHead } from "@/components/page-head";
import { inputCls } from "@/components/ui/extra";
import { Button, Empty, StatusNote } from "@/components/ui/ui";
import { CoinGeckoMark } from "@/components/coingecko-mark";
import { PhoenixLink, PhoenixMark, VelocityLink, VelocityMark } from "@/components/venue-mark";
import { api } from "@/lib/api";
import { pct, price, usd } from "@/lib/format";
import { useKedgeWallet } from "@/lib/solana-client";
import { useNetwork } from "@/components/network-mode";

type Sample = { venue: string; wallet: string; note: string };
type Decision = {
  venue: "phoenix" | "velocity";
  account: string;
  market: string;
  side: "long" | "short";
  size: number;
  entry: number;
  collateral: number;
  venueHealth: number | null;
  venueLiquidation: number | null;
  action: string;
  amount: number;
  reasons: string[];
  assessment: { health: number; liquidationPrice: number | null; liqProbability: number; distancePct: number | null };
  inputs: { price: number; coingeckoPrice: number; sigma: number | null; vol1hPct: number | null; liquidityGrade: string | null; dexGapPct: number | null; dexGapCrossPct: number | null; fundingPerDay: number | null; mmr: number };
  dryRun: true;
};
type Quote = { ok: boolean; dry: true; originLabel: string; amountIn: number; amountOut: number; feeUsd: number | null; etaSeconds: number | null; route: string; error?: string };
type Sim = {
  dryRun: true;
  signed: boolean;
  spent: boolean;
  banner: string;
  trader: string;
  samples: Sample[];
  phoenix: { ok: boolean; error: string | null; accounts: { authority: string; subaccount: number; equity: number; maintenance: number; health: number; riskState: string; positions: { symbol: string; side: string; notional: number; entry: number; liquidationPrice: number | null; coingeckoPrice: number | null }[] }[] };
  velocity: { ok: boolean; error: string | null; programId: string; accounts: { accountId: string; name: string | null; collateral: number; maintenance: number; health: number; leverage: number | null; positions: { symbol: string; side: string; size: number; entry: number; liquidationPrice: number | null }[] }[] };
  decisions: Decision[];
  quotes: Quote[];
  quoteNote: string;
  path: { liveReadOnly: string[]; needsFunds: string[] };
};

export default function MainnetPage() {
  const { mode } = useNetwork();
  const wallet = useKedgeWallet();
  const [input, setInput] = useState("");
  const [trader, setTrader] = useState("");
  const q = useQuery({
    queryKey: ["mainnet-sim", trader],
    queryFn: () => api<Sim>(`/api/mainnet/simulate?trader=${encodeURIComponent(trader)}`),
    enabled: trader.length > 20,
    refetchInterval: 30_000,
  });
  const samples = q.data?.samples ?? [];
  const connected = wallet.wallet;
  const filled = useMemo(() => input || trader, [input, trader]);

  return (
    <>
      <PageHead
        title="Mainnet dry run"
        sub="Read live Phoenix and Velocity mainnet positions, run the same CoinGecko decide() engine, and fetch a real NEAR Intents 1Click quote with dry: true. Nothing is signed, sent, or spent."
      />
      {mode !== "mainnet" && (
        <StatusNote tone="warn" className="mb-4">The Testnet/Mainnet switch in the top bar is still on Testnet. You can run this dry-run anyway; it never spends funds.</StatusNote>
      )}
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <PhoenixMark />
        <VelocityMark />
        <CoinGeckoMark />
        <span className="text-[13px] text-muted">Quotes via <a className="underline decoration-ink/25 underline-offset-[3px]" href="https://docs.near-intents.org/api-reference/oneclick/request-a-swap-quote" target="_blank" rel="noopener">NEAR Intents 1Click</a>, dry only.</span>
      </div>
      <form className="panel flex flex-col gap-2 rounded-[20px] p-3 sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (input.trim()) setTrader(input.trim()); }}>
        <input className={`${inputCls} font-mono text-[13px]`} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Paste a Solana wallet, or pick a sample" spellCheck={false} aria-label="Trader address" />
        <Button type="submit" variant="primary" icon="eye">Simulate</Button>
        {connected && (
          <Button type="button" variant="ghost" onClick={() => { setInput(connected); setTrader(connected); }}>Use connected wallet</Button>
        )}
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {(samples.length ? samples : [
          { venue: "phoenix", wallet: "GAWeZrGTaW76ZKCBpi4FtVvwUUiP6u8JCuxwjBumAvrV", note: "Phoenix sample" },
          { venue: "velocity", wallet: "H6vnSMKRdy3rzE4ogpCnyd685ovxXUNfdRyxG93gJA4Z", note: "Velocity sample" },
        ]).map((s) => (
          <button
            key={s.wallet}
            type="button"
            onClick={() => { setInput(s.wallet); setTrader(s.wallet); }}
            className={`cursor-pointer rounded-full px-3 py-1.5 text-[12.5px] ring-1 ring-inset ${trader === s.wallet ? "bg-surface text-ink ring-ink/20" : "bg-well text-ink/70 ring-transparent hover:bg-surface"}`}
          >
            {s.venue === "phoenix" ? "Phoenix" : "Velocity"} · {s.wallet.slice(0, 4)}…{s.wallet.slice(-4)}
          </button>
        ))}
      </div>
      <p className="mt-2 px-1 text-[12px] text-muted">Sample wallets are public traders with recent activity. The dry run works for any wallet or a pasted address.</p>
      {q.error && <StatusNote tone="err" className="mt-4">{(q.error as Error).message}</StatusNote>}
      {q.isFetching && !q.data && <div className="panel mt-5 h-60 animate-pulse rounded-[24px]" />}
      {q.data && (
        <div className="mt-6 space-y-5">
          <div className="grid gap-3 md:grid-cols-3">
            <Stat label="Signed a mainnet tx?" value={q.data.signed ? "Yes" : "No"} tone="up" />
            <Stat label="Spent any funds?" value={q.data.spent ? "Yes" : "No"} tone="up" />
            <Stat label="Dry-run decisions" value={String(q.data.decisions.length)} />
          </div>

          {q.data.phoenix.accounts.map((a) => (
            <SectionCard key={`phx-${a.subaccount}`} title={<span className="flex items-center gap-2"><PhoenixMark /> Phoenix subaccount {a.subaccount} <Pill tone={a.riskState === "healthy" ? "up" : "warn"}>{a.riskState}</Pill></span>} actions={<Addr value={a.authority} href={`https://solscan.io/account/${a.authority}`} />}>
              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                <Stat label="Equity" value={usd(a.equity)} />
                <Stat label="Maintenance" value={usd(a.maintenance)} />
                <div className="rounded-2xl bg-well px-4 py-3 col-span-2">
                  <div className="text-[12.5px] text-muted">Venue health</div>
                  <div className="mt-1 text-[20px] tabular-nums">{a.health.toFixed(1)}</div>
                  <HealthBar className="mt-2" health={a.health} trigger={30} warn={50} />
                </div>
              </div>
              <ul className="mt-3 divide-y divide-ink/[0.05] text-[13px]">
                {a.positions.slice(0, 12).map((p) => (
                  <li key={p.symbol} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>{p.symbol} <Pill tone={p.side === "long" ? "up" : "down"}>{p.side}</Pill></span>
                    <span className="text-muted">notional {usd(p.notional)} · entry {price(p.entry)} · liq {price(p.liquidationPrice)}</span>
                  </li>
                ))}
              </ul>
            </SectionCard>
          ))}
          {q.data.phoenix.ok && q.data.phoenix.accounts.length === 0 && <div className="panel rounded-[24px] p-5"><Empty title="No Phoenix account" text="This address has no Phoenix trader state on mainnet." /></div>}
          {q.data.phoenix.error && <StatusNote tone="err">Phoenix: {q.data.phoenix.error}</StatusNote>}

          {q.data.velocity.accounts.map((a) => (
            <SectionCard key={`vel-${a.accountId}`} title={<span className="flex items-center gap-2"><VelocityMark /> Velocity {a.name || "subaccount"} <Pill tone={a.health >= 30 ? "up" : "warn"}>health {a.health.toFixed(0)}</Pill></span>} actions={<Addr value={a.accountId} href={`https://solscan.io/account/${a.accountId}`} />}>
              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                <Stat label="Collateral" value={usd(a.collateral)} />
                <Stat label="Maintenance" value={usd(a.maintenance)} />
                <Stat label="Leverage" value={a.leverage ? a.leverage.toFixed(2) + "×" : "–"} />
                <div className="rounded-2xl bg-well px-4 py-3">
                  <div className="text-[12.5px] text-muted">Venue health</div>
                  <div className="mt-1 text-[20px] tabular-nums">{a.health.toFixed(1)}</div>
                  <HealthBar className="mt-2" health={a.health} trigger={30} warn={50} />
                </div>
              </div>
              <ul className="mt-3 divide-y divide-ink/[0.05] text-[13px]">
                {a.positions.map((p) => (
                  <li key={p.symbol} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>{p.symbol} <Pill tone={p.side === "long" ? "up" : "down"}>{p.side}</Pill></span>
                    <span className="text-muted">size {p.size.toFixed(4)} · entry {price(p.entry)} · liq {price(p.liquidationPrice)}</span>
                  </li>
                ))}
              </ul>
              {!a.positions.length && <p className="mt-3 text-[13px] text-muted">Account exists, no open perp positions right now.</p>}
            </SectionCard>
          ))}
          {q.data.velocity.ok && q.data.velocity.accounts.length === 0 && <div className="panel rounded-[24px] p-5"><Empty title="No Velocity mainnet account" text="This address has no Velocity account on mainnet. The Data API is public and read-only." /></div>}
          {q.data.velocity.error && <StatusNote tone="err">Velocity: {q.data.velocity.error}</StatusNote>}

          <SectionCard title="What the guard would do" icon="robot" actions={<Pill tone="warn">dry run</Pill>}>
            {!q.data.decisions.length && <Empty title="No positions to score" text="Paste an address that has a Phoenix or Velocity mainnet position, or pick a sample." />}
            <ul className="divide-y divide-ink/[0.05]">
              {q.data.decisions.map((d, i) => (
                <li key={i} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px]">{d.market}</span>
                    <Pill tone={d.side === "long" ? "up" : "down"}>{d.side}</Pill>
                    <Pill tone={d.action === "top_up" ? "sky" : d.action === "hold" ? "up" : d.action === "warn" ? "warn" : "down"}>{d.action.replace("_", " ")}</Pill>
                    <span className="text-[12px] text-muted">{d.venue} · health {d.assessment.health.toFixed(1)} · liq odds {pct(d.assessment.liqProbability * 100, 1)}</span>
                    {d.amount > 0 && <span className="ml-auto text-[14px] tabular-nums">would add {usd(d.amount)}</span>}
                  </div>
                  <p className="mt-1 text-[12.5px] leading-[18px] text-muted">{d.reasons.join(" ")}</p>
                  <div className="mt-1.5 text-[11.5px] text-muted">
                    CoinGecko {price(d.inputs.coingeckoPrice)} · σ 1h {d.inputs.vol1hPct != null ? pct(d.inputs.vol1hPct, 2) : "–"} · grade {d.inputs.liquidityGrade ?? "–"}
                    {d.inputs.dexGapPct != null ? ` · vs aggregate ${d.inputs.dexGapPct.toFixed(2)}%` : ""}
                    {d.inputs.dexGapCrossPct != null ? ` · cross-pool ${d.inputs.dexGapCrossPct.toFixed(2)}%` : ""}
                  </div>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard title="NEAR Intents 1Click quote" icon="bridge" actions={<Pill tone="warn">dry: true</Pill>}>
            <p className="mb-3 text-[13px] text-muted">{q.data.quoteNote} Route: USDC on Base, Arbitrum or Ethereum → USDC on Solana. No deposit address is requested or shown.</p>
            <div className="grid gap-3 md:grid-cols-3">
              {q.data.quotes.map((c) => (
                <div key={c.originLabel} className="rounded-2xl bg-well px-4 py-3">
                  <div className="text-[13px] font-medium">{c.originLabel} → Solana</div>
                  {c.ok ? (
                    <>
                      <div className="mt-1 text-[20px] tabular-nums">{c.amountOut.toFixed(4)} USDC</div>
                      <div className="text-[12px] text-muted">for {c.amountIn.toFixed(2)} in · fee {c.feeUsd != null ? usd(c.feeUsd) : "–"} · ETA {c.etaSeconds != null ? `${c.etaSeconds}s` : "–"}</div>
                      <div className="mt-1 text-[11.5px] text-muted">{c.route}</div>
                    </>
                  ) : (
                    <div className="mt-1 text-[12.5px] text-down">{c.error ?? "No quote"}</div>
                  )}
                </div>
              ))}
            </div>
          </SectionCard>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="panel rounded-[22px] p-5">
              <div className="mb-2 text-[15px]">Live today, read-only</div>
              <ul className="list-disc space-y-1 pl-5 text-[13.5px] leading-5 text-ink/75">{q.data.path.liveReadOnly.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
            <div className="panel rounded-[22px] p-5">
              <div className="mb-2 text-[15px]">Needs funds — not built, not run</div>
              <ul className="list-disc space-y-1 pl-5 text-[13.5px] leading-5 text-ink/75">{q.data.path.needsFunds.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          </div>
          <p className="text-[12px] text-muted">Program <span className="font-mono">{q.data.velocity.programId}</span> · <PhoenixLink>Phoenix docs</PhoenixLink> · <VelocityLink>Velocity docs</VelocityLink> · Agent: <span className="font-mono">GET /api/mainnet/simulate?trader={filled || "{wallet}"}</span></p>
        </div>
      )}
    </>
  );
}
