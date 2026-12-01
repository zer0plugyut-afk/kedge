"use client";

import { useEffect, useMemo, useState } from "react";
import { HealthBar, Pill, SectionCard, StepsReceipt, Stat } from "@/components/kit";
import { PageHead } from "@/components/page-head";
import { PriceChart, type ChartMarker, type PriceLine } from "@/components/price-chart";
import { Icon } from "@/components/ui/icons";
import { Button, StatusNote, Switch } from "@/components/ui/ui";
import { ProgressBars } from "@/components/ui/extra";
import { api, useReplay, type ReplayState } from "@/lib/api";
import { liquidationPrice } from "@/lib/risk/engine";
import { price, time, usd } from "@/lib/format";
import type { Scenario } from "@/lib/scenarios";

export default function ReplayPage() {
  const [fast, setFast] = useState(false);
  const q = useReplay(fast);
  const r = q.data?.replay ?? null;
  const running = !!r && ["loading", "running", "topping-up"].includes(r.status);
  useEffect(() => setFast(running), [running]);
  const [real, setReal] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const start = async (s: Scenario) => {
    setErr(null);
    try {
      await api("/api/replay", { body: { scenario: s.id, real } });
      setFast(true);
      await q.refetch();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const cooldown = q.data?.budget.cooldownLeftMs ?? 0;
  return (
    <>
      <PageHead
        title="Replay a crash"
        sub="Run the live guard through a real past crash. Candles are historical CoinGecko data (onchain pool OHLCV); the decisions are the same code the keeper runs. Top-ups can be real testnet top-ups into the demo account; the replay clock pauses while one settles (about a minute, which fits inside one 5-minute candle)."
      />
      <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-3">
          {(q.data?.scenarios ?? []).map((s) => (
            <div key={s.id} className={`panel rounded-[20px] p-4 ${r?.scenario.id === s.id ? "ring-2 ring-sky" : ""}`}>
              <div className="flex items-center gap-2">
                <span className="text-[16px] tracking-[-0.02em]">{s.title}</span>
                <Pill tone="warn">replay</Pill>
              </div>
              <p className="mt-1.5 text-[12.5px] leading-[18px] text-muted">{s.blurb}</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Pill>{s.side} {s.leverage}×</Pill>
                <Pill>{s.margin} dUSDT margin</Pill>
                <Pill>{s.source.kind === "pool" ? `${s.source.dex} pool · 5m` : "CoinGecko OHLC"}</Pill>
              </div>
              <Button variant="primary" icon="play" className="mt-3 w-full" disabled={running} onClick={() => void start(s)}>
                Replay
              </Button>
            </div>
          ))}
          <div className="flex items-center justify-between rounded-2xl bg-well px-4 py-3">
            <div className="min-w-0">
              <div className="text-[14px]">Real top-ups</div>
              <div className="text-[12px] leading-4 text-muted">{cooldown > 0 ? `Next real run in ${Math.ceil(cooldown / 60000)} min; until then they're simulated.` : `Up to ${q.data?.budget.realBudget ?? 60} USDC per run, NEAR → Tidepool → Velocity.`}</div>
            </div>
            <Switch checked={real} onChange={setReal} label="Real top-ups" />
          </div>
          {err && <StatusNote tone="err">{err}</StatusNote>}
        </div>
        <div className="min-w-0">{r ? <ReplayView r={r} /> : <div className="panel grid h-[420px] place-items-center rounded-[24px] text-[14px] text-muted">Pick a crash to replay.</div>}</div>
      </div>
    </>
  );
}

function ReplayView({ r }: { r: ReplayState }) {
  const last = r.frames[r.frames.length - 1];
  const guardedLiq = r.position.size ? liquidationPrice(r.position) : null;
  const lines = useMemo<PriceLine[]>(
    () => [
      { price: r.position.entry, title: "Entry", color: "#8c9199", dashed: true },
      ...(r.liquidationPrice ? [{ price: r.liquidationPrice, title: "Liq. without Kedge", color: "#e0384b" }] : []),
      ...(guardedLiq && Math.abs(guardedLiq - (r.liquidationPrice ?? 0)) > 1e-9 ? [{ price: guardedLiq, title: "Liq. with Kedge", color: "#1f6fb8", dashed: true }] : []),
    ],
    [r.position, r.liquidationPrice, guardedLiq],
  );
  const markers = useMemo<ChartMarker[]>(
    () => [
      ...r.topUps.map((t): ChartMarker => ({ time: t.candleTime, text: `+${t.deposited.toFixed(1)} ${t.real ? "real" : "sim"}`, color: t.real ? "#1f6fb8" : "#9b87f5", position: "belowBar", shape: "arrowUp" })),
      ...(r.unguarded.liquidatedAt ? [{ time: r.unguarded.liquidatedAt, text: "No guard: liquidated", color: "#e0384b", position: "aboveBar" as const, shape: "arrowDown" as const }] : []),
    ],
    [r.topUps, r.unguarded.liquidatedAt],
  );
  const health = useMemo(() => r.frames.map((f) => ({ time: f.time, value: f.health })), [r.frames]);
  const done = r.status === "done" || r.status === "stopped" || r.status === "failed";
  const spent = r.topUps.reduce((a, t) => a + t.deposited, 0);
  const progress = r.total ? r.frames.length / r.total : 0;
  return (
    <div className="space-y-5">
      <SectionCard
        title={r.scenario.title}
        icon="replay"
        actions={<Pill tone={r.status === "topping-up" ? "sky" : r.status === "running" ? "warn" : r.status === "done" ? "up" : r.status === "failed" ? "down" : "neutral"}>{r.status === "topping-up" ? "real top-up settling" : r.status}</Pill>}
      >
        <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.07]">
          <div className="h-full rounded-full bg-ink transition-[width] duration-500" style={{ width: `${progress * 100}%` }} />
        </div>
        <div className="rounded-2xl bg-well/60 p-2 ring-1 ring-inset ring-ink/[0.04]">
          <PriceChart candles={r.frames} lines={lines} markers={markers} health={health} height={380} />
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-2 text-[11.5px] text-muted">
          <span>{last ? time(last.time * 1000) : "Loading candles from CoinGecko…"}</span>
          <span>Maintenance {(r.position.mmr * 100).toFixed(2)}% · {r.mmrSource}</span>
        </div>
      </SectionCard>
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Price" value={price(last?.close)} sub={`entry ${price(r.position.entry)}`} />
        <Stat label="Margin now" value={usd(r.position.collateral)} sub={`${r.topUps.length} top-up${r.topUps.length === 1 ? "" : "s"}`} />
        <div className="rounded-2xl bg-well px-4 py-3">
          <div className="text-[12.5px] text-muted">Health (guarded)</div>
          <div className="mt-1 text-[20px] tabular-nums">{last ? last.health.toFixed(1) : "–"}</div>
          <HealthBar className="mt-2" health={last?.health ?? 100} trigger={30} warn={50} />
        </div>
        <Stat label="Spent" value={usd(spent)} sub={`${r.topUps.filter((t) => t.real).length} real · ${r.topUps.filter((t) => !t.real).length} simulated`} />
      </div>
      {r.live && (
        <SectionCard title="Real top-up in flight" icon="bolt">
          <div className="rounded-2xl bg-well px-4 py-3.5">
            <StepsReceipt steps={r.live} />
          </div>
        </SectionCard>
      )}
      {done && r.status === "done" && (
        <div className="grid gap-3 md:grid-cols-2">
          <Outcome bad={!!r.unguarded.liquidatedAt} title="Without Kedge" text={r.unguarded.liquidatedAt ? `Liquidated at ${time(r.unguarded.liquidatedAt * 1000)} (${price(r.unguarded.price)}). The ${r.scenario.margin} dUSDT margin is gone.` : "Survived without help."} />
          <Outcome bad={!!r.guarded.liquidatedAt} title="With Kedge" text={r.guarded.liquidatedAt ? `Liquidated at ${time(r.guarded.liquidatedAt * 1000)} despite ${usd(spent)} of top-ups: the caps or the gap were too much.` : `Survived. ${usd(spent)} added across ${r.topUps.length} top-up${r.topUps.length === 1 ? "" : "s"}, all within the caps.`} />
        </div>
      )}
      {r.error && <StatusNote tone="err">{r.error}</StatusNote>}
      {r.topUps.some((t) => t.real) && (
        <SectionCard title="Receipts" icon="check-circle">
          <div className="grid gap-3 lg:grid-cols-2">
            {r.topUps.filter((t) => t.real).map((t) => (
              <div key={t.candleTime} className="rounded-2xl bg-well px-4 py-3.5">
                <div className="mb-2 text-[13px]">{t.amount.toFixed(2)} USDC at {time(t.candleTime * 1000)} (replay time)</div>
                <StepsReceipt steps={t.steps} />
              </div>
            ))}
          </div>
        </SectionCard>
      )}
      <ProgressBars stages={[{ label: "CoinGecko candles", state: r.frames.length ? "done" : "now" }, { label: "Guard decisions", state: done ? "done" : r.frames.length ? "now" : "wait" }, { label: "Outcome", state: done ? "done" : "wait" }]} />
    </div>
  );
}

function Outcome({ bad, title, text }: { bad: boolean; title: string; text: string }) {
  return (
    <div className={`rounded-[20px] p-4 ring-1 ring-inset ${bad ? "bg-down/[0.06] ring-down/20" : "bg-up/[0.07] ring-up/20"}`}>
      <div className="flex items-center gap-2 text-[15px]">
        <Icon name={bad ? "x-circle" : "check-circle"} size={18} className={bad ? "text-down" : "text-up"} /> {title}
      </div>
      <p className="mt-1.5 text-[13px] leading-[19px] text-ink/75">{text}</p>
    </div>
  );
}
