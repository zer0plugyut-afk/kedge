"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { LineChart } from "@/components/line-chart";
import { Pill, SectionCard, Stat } from "@/components/kit";
import { PageHead } from "@/components/page-head";
import { Field, inputCls } from "@/components/ui/extra";
import { Segmented, StatusNote } from "@/components/ui/ui";
import { api } from "@/lib/api";
import { MARKETS } from "@/lib/markets";
import { num, pct, price, time, usd } from "@/lib/format";

type Trade = { openedAt: number; entry: number; unguarded: "survived" | "liquidated"; guarded: "survived" | "liquidated"; liquidatedAt: number | null; spent: number; topUps: number; minHealth: number };
type Result = { market: string; side: string; leverage: number; days: number; hold: number; mmr: number; marginSource: string; prices: [number, number][]; trades: Trade[]; liquidatedUnguarded: number; liquidatedGuarded: number; saved: number; topUps: number; spent: number; spentPerSave: number | null; falseAlarms: number };

export default function BacktestPage() {
  const [market, setMarket] = useState("FARTCOIN");
  const [side, setSide] = useState<"long" | "short">("long");
  const [lev, setLev] = useState("5");
  const [days, setDays] = useState("60");
  const [maxTopUp, setMaxTopUp] = useState("25");
  const [dailyCap, setDailyCap] = useState("100");
  const params = `market=${market}&side=${side}&leverage=${lev}&days=${days}&maxTopUp=${maxTopUp}&dailyCap=${dailyCap}&hold=72`;
  const q = useQuery({ queryKey: ["backtest", params], queryFn: () => api<Result>(`/api/backtest?${params}`), staleTime: 300_000 });
  const r = q.data;
  const markers = useMemo(
    () =>
      (r?.trades ?? [])
        .filter((t) => t.unguarded === "liquidated" || t.guarded === "liquidated")
        .map((t) => ({ time: Math.floor(t.openedAt / 1000), color: t.guarded === "liquidated" ? "#e0384b" : "#0a9b4a", text: t.guarded === "liquidated" ? "lost" : "saved", shape: (t.guarded === "liquidated" ? "arrowDown" : "circle") as "arrowDown" | "circle" })),
    [r],
  );
  return (
    <>
      <PageHead
        title="Backtest"
        sub="Open the same 100 dUSDT position every 12 hours through CoinGecko market_chart/range (hourly up to 90 days, daily beyond — majors go back to 2018), hold it 72 hours, and compare: no guard vs Kedge. Top-ups land one bar later, to model bridging. Daily/hourly closes miss wicks; the crash replay uses 5-minute pool candles."
      />
      <SectionCard title="Setup" icon="sliders">
        <div className="flex flex-wrap gap-1.5">
          {MARKETS.map((m) => (
            <button key={m.id} type="button" onClick={() => setMarket(m.id)} className={`h-8 cursor-pointer rounded-full px-3 text-[13px] ${market === m.id ? "bg-ink text-on-ink" : "bg-well text-ink/70 hover:text-ink"}`}>
              {m.id}
            </button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
          <Field label="Side"><Segmented options={["long", "short"] as const} value={side} onChange={setSide} label="Side" size="md" /></Field>
          <Field label="Leverage"><input className={inputCls} inputMode="decimal" value={lev} onChange={(e) => setLev(e.target.value)} /></Field>
          <Field label="Days of history">
            <input className={inputCls} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
            <div className="mt-1.5 flex gap-1">
              {["60", "365", "2000"].map((d) => (
                <button key={d} type="button" className={`rounded-full px-2 py-0.5 text-[11.5px] ${days === d ? "bg-ink text-on-ink" : "bg-well text-muted"}`} onClick={() => setDays(d)}>{d === "2000" ? "max ~2018" : `${d}d`}</button>
              ))}
            </div>
          </Field>
          <Field label="Max top-up"><input className={inputCls} inputMode="decimal" value={maxTopUp} onChange={(e) => setMaxTopUp(e.target.value)} /></Field>
          <Field label="Daily cap"><input className={inputCls} inputMode="decimal" value={dailyCap} onChange={(e) => setDailyCap(e.target.value)} /></Field>
        </div>
      </SectionCard>
      {q.error && <StatusNote tone="err" className="mt-4">{(q.error as Error).message}</StatusNote>}
      <div className="mt-5 grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Positions" value={r ? r.trades.length : "–"} sub={r ? `${r.days} days, ${r.side} ${r.leverage}×` : "–"} />
        <Stat label="Liquidated, no guard" value={r ? r.liquidatedUnguarded : "–"} tone="down" sub={r && r.trades.length ? pct((r.liquidatedUnguarded / r.trades.length) * 100, 0) : "–"} />
        <Stat label="Liquidated, Kedge" value={r ? r.liquidatedGuarded : "–"} tone={r && r.liquidatedGuarded ? "warn" : "up"} sub={r && r.trades.length ? pct((r.liquidatedGuarded / r.trades.length) * 100, 0) : "–"} />
        <Stat label="Saved" value={r ? r.saved : "–"} tone="up" />
        <Stat label="Top-ups spent" value={r ? usd(r.spent) : "–"} sub={r ? `${r.topUps} top-ups` : "–"} />
        <Stat label="Cost per save" value={r ? usd(r.spentPerSave) : "–"} sub={r ? `${r.falseAlarms} top-ups on trades that survived anyway` : "–"} />
      </div>
      <SectionCard title={`${market} · CoinGecko hourly`} icon="backtest" className="mt-5" actions={r && <span className="text-[12px] text-muted">maint. {pct(r.mmr * 100, 2)} · {r.marginSource}</span>}>
        {r ? <LineChart points={r.prices} markers={markers} /> : <div className="h-[300px] animate-pulse rounded-xl bg-ink/[0.03]" />}
      </SectionCard>
      {r && (
        <SectionCard title="Every position" icon="list" className="mt-5">
          <div className="scrollbar-none -mx-5 max-h-[420px] overflow-auto px-5">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead className="sticky top-0 bg-surface">
                <tr className="text-left text-[12px] text-muted">
                  <th className="pb-2 font-normal">Opened</th>
                  <th className="pb-2 text-right font-normal">Entry</th>
                  <th className="pb-2 text-right font-normal">No guard</th>
                  <th className="pb-2 text-right font-normal">Kedge</th>
                  <th className="pb-2 text-right font-normal">Top-ups</th>
                  <th className="pb-2 text-right font-normal">Min health</th>
                </tr>
              </thead>
              <tbody>
                {r.trades.map((t) => (
                  <tr key={t.openedAt} className="border-t border-ink/[0.05]">
                    <td className="py-2">{time(t.openedAt)}</td>
                    <td className="py-2 text-right tabular-nums">{price(t.entry)}</td>
                    <td className="py-2 text-right">{t.unguarded === "liquidated" ? <Pill tone="down">liquidated</Pill> : <Pill>survived</Pill>}</td>
                    <td className="py-2 text-right">{t.guarded === "liquidated" ? <Pill tone="down">liquidated</Pill> : <Pill tone={t.unguarded === "liquidated" ? "up" : "neutral"}>{t.unguarded === "liquidated" ? "saved" : "survived"}</Pill>}</td>
                    <td className="py-2 text-right tabular-nums">{t.topUps ? `${t.topUps} · ${usd(t.spent)}` : "–"}</td>
                    <td className="py-2 text-right tabular-nums">{num(t.minHealth, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </>
  );
}
