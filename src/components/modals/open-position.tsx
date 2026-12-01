"use client";

import { CoinGeckoMark } from "@/components/coingecko-mark";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useAccount, useMarkets } from "@/lib/api";
import { price as fmtPrice, pct, usd } from "@/lib/format";
import { health, liquidationPrice, priceAtHealth, touchProbability } from "@/lib/risk/engine";
import { useKedgeWallet } from "@/lib/solana-client";
import type { MarketRow, Side } from "@/lib/types";
import { FlowFooter, useFlow, type Step } from "../flow";
import { AmountWell, Modal } from "../ui/extra";
import { Icon } from "../ui/icons";
import { Segmented, StatusNote } from "../ui/ui";
import { useOpenModal } from "../app-shell";

/** Open position: pick a market, then size it with a live risk preview. */
export function OpenPositionModal({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [market, setMarket] = useState<string | null>(null);
  const markets = useMarkets();
  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) setTimeout(() => setMarket(null), 200);
  };
  const m = markets.data?.find((x) => x.id === market);
  return (
    <Modal open={open} onOpenChange={close} title={m ? `${m.id} perp` : "Open position"}>
      {!m ? (
        <MarketPicker markets={markets.data ?? []} onPick={setMarket} />
      ) : (
        <>
          <button type="button" onClick={() => setMarket(null)} className="-mt-1 mb-3 inline-flex cursor-pointer items-center gap-1 text-[13px] text-muted hover:text-ink">
            <Icon name="arrow-left" size={14} /> All markets
          </button>
          <OpenForm m={m} onClose={() => close(false)} />
        </>
      )}
    </Modal>
  );
}

function MarketPicker({ markets, onPick }: { markets: MarketRow[]; onPick: (id: string) => void }) {
  const Tile = ({ m }: { m: MarketRow }) => (
    <button
      type="button"
      onClick={() => onPick(m.id)}
      className="group flex cursor-pointer flex-col gap-3 rounded-2xl bg-well p-3.5 text-left ring-1 ring-inset ring-transparent transition-[background-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:bg-surface hover:shadow-[0_10px_24px_-14px_rgba(10,20,40,0.35)] hover:ring-ink/[0.07]"
    >
      <span className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />
        <span className="text-[15px] tracking-[-0.02em]">{m.id}</span>
        <span className="ml-auto text-[11.5px] text-muted">{m.signals ? `${m.signals.maxLeverage}×` : ""}</span>
      </span>
      <span className="leading-tight">
        <span className="block text-[14px] tabular-nums">{fmtPrice(m.signals?.price)}</span>
        <span className={`block text-[12px] tabular-nums ${(m.signals?.change24h ?? 0) >= 0 ? "text-up" : "text-down"}`}>{pct(m.signals?.change24h, 2, true)} 24h</span>
      </span>
    </button>
  );
  const majors = markets.filter((m) => !m.longTail), tail = markets.filter((m) => m.longTail);
  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 flex items-center gap-1.5 text-[13px] text-muted"><Icon name="anchor" size={13} /> Long tail, Phoenix margin specs</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{tail.map((m) => <Tile key={m.id} m={m} />)}</div>
      </section>
      <section>
        <h3 className="mb-2 flex items-center gap-1.5 text-[13px] text-muted"><Icon name="stack" size={13} /> Majors, Velocity devnet margin</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{majors.map((m) => <Tile key={m.id} m={m} />)}</div>
      </section>
      <p className="text-[12px] leading-4 text-muted">Velocity devnet's price feed is stale, so this is a paper trade at the live CoinGecko price, backed by your real dUSDT.</p>
      <CoinGeckoMark className="mt-2" />
    </div>
  );
}

function OpenForm({ m, onClose }: { m: MarketRow; onClose: () => void }) {
  const qc = useQueryClient();
  const openModal = useOpenModal();
  const { wallet, signAction } = useKedgeWallet();
  const acct = useAccount(wallet);
  const [side, setSide] = useState<Side>("long");
  const s = m.signals!;
  const levs = [2, 3, 5, 10, 20].filter((x) => x <= s.maxLeverage);
  const [lev, setLev] = useState(String(Math.min(5, s.maxLeverage)));
  const [margin, setMargin] = useState("50");
  const free = acct.data?.free ?? 0;
  const g = acct.data?.guard;
  const p = useMemo(() => {
    const mg = Number(margin) || 0;
    const pos = { side, size: (mg * Number(lev)) / s.price, entry: s.price, collateral: mg, mmr: s.mmr };
    const liq = liquidationPrice(pos);
    return { pos, liq, trig: priceAtHealth(pos, g?.triggerHealth ?? 30), h: health(pos, s.price), odds: s.sigma ? touchProbability(s.price, liq, side, s.sigma * (s.liquidity?.multiplier ?? 1), g?.horizonMin ?? 60) : 0 };
  }, [margin, lev, side, s, g]);
  const steps = useMemo<Step<object>[]>(
    () => [
      {
        label: "Sign the order (free message)",
        run: async () => {
          await signAction("open-position", { market: m.id, side, leverage: Number(lev), margin: Number(margin) }, "/api/positions");
          await qc.invalidateQueries({ queryKey: ["account"] });
        },
      },
    ],
    [m.id, side, lev, margin, signAction, qc],
  );
  const flow = useFlow(steps, () => ({}));
  if (!wallet) return <StatusNote tone="warn">Connect a wallet to open a position.</StatusNote>;
  if (acct.data && !acct.data.velocity.exists)
    return (
      <div className="space-y-3">
        <StatusNote tone="warn">Set up your guard first: it creates your Velocity account and funds it with test dUSDT.</StatusNote>
        <button type="button" className="text-[14px] underline" onClick={() => openModal("setup")}>Set up guard</button>
      </div>
    );
  const bad = !(Number(margin) >= 5 && Number(margin) <= free + 1e-6);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented options={["long", "short"] as const} value={side} onChange={setSide} label="Side" size="md" />
        <Segmented options={levs.map(String)} value={lev} onChange={setLev} label="Leverage" />
      </div>
      <AmountWell label="Margin" value={margin} onChange={setMargin} max={() => setMargin(String(Math.floor(free)))} suffix={<span className="pr-2 text-[14px] text-muted">dUSDT</span>} hint={`${usd(free)} of your Velocity collateral is free`} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-2xl bg-well px-4 py-3 text-[13px]">
        <Row k="Entry (CoinGecko)" v={fmtPrice(s.price)} />
        <Row k="Notional" v={usd((Number(margin) || 0) * Number(lev))} />
        <Row k="Liquidation" v={<span className="text-down">{fmtPrice(p.liq)}</span>} />
        <Row k="Guard trigger" v={<span className="text-tail-ink">{fmtPrice(p.trig)}</span>} />
        <Row k="Maintenance" v={pct(s.mmr * 100, 2)} />
        <Row k={`Liq. odds ${g?.horizonMin ?? 60}m`} v={pct(p.odds * 100, 1)} />
      </dl>
      <p className="-mt-1 text-[11.5px] leading-4 text-muted">Maintenance margin from {s.marginSource}.</p>
      {flow.started && flow.view}
      <FlowFooter flow={flow} cta={`Open ${side} ${lev}×`} onClose={onClose} disabled={bad} doneText="Position open. The keeper picks it up on its next check (15s)." />
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex min-w-0 items-center justify-between gap-2">
    <dt className="truncate text-muted">{k}</dt>
    <dd className="shrink-0 tabular-nums">{v}</dd>
  </div>
);
