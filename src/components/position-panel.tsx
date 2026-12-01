"use client";

import { useMemo, useState } from "react";
import { useCandles } from "@/lib/api";
import { ago, num, pct, price, usd } from "@/lib/format";
import type { Guard, Position, TopUp } from "@/lib/types";
import { ACTION_LABEL, ACTION_TONE, HealthBar, Pill, Stat, useTick } from "./kit";
import { PriceChart, type ChartMarker, type PriceLine } from "./price-chart";
import { Icon } from "./ui/icons";

export function pnlOf(p: Position, at: number) {
  return p.side === "long" ? p.size * (at - p.entry) : p.size * (p.entry - at);
}

/** One guarded position: CoinGecko candles with entry / trigger / liquidation lines, and the keeper's live decision. */
export function PositionPanel({ p, guard, topUps = [], compact = false }: { p: Position; guard: Guard; topUps?: TopUp[]; compact?: boolean }) {
  useTick(5000);
  const [range, setRange] = useState<"24h" | "30d" | "1y" | "max">("24h");
  const candles = useCandles(p.market, range);
  const live = p.live;
  const a = live?.assessment;
  const lines = useMemo<PriceLine[]>(
    () => [
      { price: p.entry, title: "Entry", color: "#8c9199", dashed: true },
      ...(a?.triggerPrice ? [{ price: a.triggerPrice, title: "Guard trigger", color: "#ffb020", dashed: true }] : []),
      ...(a?.liquidationPrice ? [{ price: a.liquidationPrice, title: "Liquidation", color: "#e0384b" }] : []),
      ...(live && live.shadowPct ? [{ price: live.price, title: `Shadow ${live.shadowPct > 0 ? "+" : ""}${live.shadowPct}%`, color: "#9b87f5", dashed: true }] : []),
    ],
    [p.entry, a?.triggerPrice, a?.liquidationPrice, live],
  );
  const markers = useMemo<ChartMarker[]>(
    () => topUps.filter((t) => t.position_id === p.id && t.status === "done").map((t) => ({ time: Math.floor(t.started_at / 1000 / 300) * 300, text: `+${t.amount}`, color: "#1f6fb8", position: "belowBar", shape: "arrowUp" })),
    [topUps, p.id],
  );
  const pnl = live ? pnlOf(p, live.price) : null;
  return (
    <div className={`grid min-w-0 gap-4 ${compact ? "" : "xl:grid-cols-[minmax(0,1fr)_340px]"}`}>
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px] text-muted">
          <Pill tone={p.side === "long" ? "up" : "down"} icon={p.side === "long" ? "trend-up" : "trend-down"}>
            {p.market} {p.side} {num((p.size * p.entry) / Math.max(1e-9, p.margin), 1)}×
          </Pill>
          {live && <Pill tone={ACTION_TONE[live.decision.action]}>{ACTION_LABEL[live.decision.action]}</Pill>}
          {live?.shadowPct ? <Pill tone="sky" icon="eye">Shadow price {live.shadowPct > 0 ? "+" : ""}{live.shadowPct}%</Pill> : null}
          <span className="ml-auto truncate text-right">
            {candles.data ? (candles.data.pool ? `${candles.data.pool.name} · ${candles.data.pool.dex} · ${candles.data.interval}` : `CoinGecko OHLC · ${candles.data.interval}`) : "Loading candles…"}
          </span>
        </div>
        <div className="mb-2 flex flex-wrap gap-1">
          {(["24h", "30d", "1y", "max"] as const).map((r) => (
            <button key={r} type="button" onClick={() => setRange(r)} className={`rounded-full px-2.5 py-0.5 text-[11.5px] ${range === r ? "bg-ink text-on-ink" : "bg-well text-muted hover:text-ink"}`}>{r === "max" ? "max (2018+)" : r}</button>
          ))}
        </div>
        <div className="rounded-2xl bg-well/60 p-2 ring-1 ring-inset ring-ink/[0.04]">
          {candles.data ? <PriceChart candles={candles.data.candles} lines={lines} markers={markers} height={compact ? 260 : 340} /> : <div style={{ height: compact ? 260 : 340 }} className="animate-pulse rounded-xl bg-ink/[0.03]" />}
        </div>
      </div>
      {!compact && (
        <div className="min-w-0 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Price (CoinGecko)" value={price(live?.inputs.coingeckoPrice)} sub={live ? `checked ${ago(live.at)}` : "–"} />
            <Stat label="Unrealized PnL" value={usd(pnl)} tone={pnl === null ? undefined : pnl >= 0 ? "up" : "down"} sub={`entry ${price(p.entry)}`} />
            <Stat label="Liquidation" value={price(a?.liquidationPrice)} tone="down" sub={a?.distancePct !== null && a?.distancePct !== undefined ? `${pct(a.distancePct)} away` : "–"} />
            <Stat label={`Liq. odds · ${guard.horizonMin}m`} value={pct((a?.liqProbability ?? 0) * 100)} tone={(a?.liqProbability ?? 0) >= guard.maxLiqProbability ? "down" : undefined} sub={`limit ${pct(guard.maxLiqProbability * 100, 0)}`} />
          </div>
          <div className="rounded-2xl bg-well px-4 py-3">
            <div className="mb-2 flex items-center justify-between text-[13px]">
              <span className="text-muted">Health</span>
              <span className="tabular-nums">{num(a?.health, 1)}</span>
            </div>
            <HealthBar health={a?.health ?? 100} trigger={guard.triggerHealth} warn={guard.warnHealth} />
            <div className="mt-2 flex justify-between text-[11.5px] text-muted">
              <span>Margin {usd(p.margin)}</span>
              <span>Maint. {usd(a?.maintenance)}</span>
            </div>
          </div>
          {live && (
            <div className="rounded-2xl bg-well px-4 py-3 text-[12.5px] leading-[18px]">
              <div className="mb-1.5 flex items-center gap-1.5 text-[13px]">
                <Icon name="robot" size={15} className="text-ink/60" /> Why
              </div>
              <ul className="space-y-1 text-ink/75">
                {live.decision.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11.5px] text-muted">
                <span>σ 1h {pct(live.inputs.vol1hPct, 2)}</span>
                <span>Liquidity {live.inputs.liquidityGrade ?? "major"}{live.inputs.liquidityMultiplier ? ` (×${live.inputs.liquidityMultiplier})` : ""}</span>
                <span>Funding/day {usd(live.inputs.fundingPerDay)}</span>
                <span>MMR {pct(live.inputs.mmr * 100, 2)}</span>
                {live.inputs.tradeFlowNetUsd != null && <span className="col-span-2">Lead pool 15m net {usd(live.inputs.tradeFlowNetUsd)} {live.inputs.tradeFlowNetUsd < 0 ? "sold" : "bought"}</span>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
