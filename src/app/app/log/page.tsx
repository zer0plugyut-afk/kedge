"use client";

import { useState } from "react";
import { Pill, StepsReceipt, TxLinks } from "@/components/kit";
import { CoinGeckoMark } from "@/components/coingecko-mark";
import { PageHead } from "@/components/page-head";
import { Icon, type IconName } from "@/components/ui/icons";
import { Empty, Segmented } from "@/components/ui/ui";
import { useViewed } from "@/components/viewed";
import { useLog } from "@/lib/api";
import { explainBlock } from "@/lib/block-reason";
import { num, pct, price, time, tz, usd } from "@/lib/format";
import type { Event, Step, TxRef } from "@/lib/types";

const KIND: Record<string, { icon: IconName; tone: "neutral" | "up" | "down" | "warn" | "sky" | "ink" }> = {
  decision: { icon: "robot", tone: "neutral" },
  topup: { icon: "bolt", tone: "sky" },
  position: { icon: "position", tone: "neutral" },
  guard: { icon: "sliders", tone: "neutral" },
  account: { icon: "key", tone: "neutral" },
  faucet: { icon: "faucet", tone: "neutral" },
  replay: { icon: "replay", tone: "warn" },
};
const FILTERS = ["All", "Top-ups", "Decisions", "Account"] as const;

export default function LogPage() {
  const { wallet } = useViewed();
  const [limit, setLimit] = useState(50);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const log = useLog(wallet, limit);
  const events = (log.data ?? []).filter((e) => filter === "All" || (filter === "Top-ups" ? e.kind === "topup" || e.kind === "replay" : filter === "Decisions" ? e.kind === "decision" : !["topup", "decision", "replay"].includes(e.kind)));
  return (
    <>
      <PageHead
        title="Decision log"
        sub={`Every decision the keeper makes, with the exact inputs it used, and every top-up with a receipt for each hop. Logged when the action changes and every 30 minutes. Times in ${tz()}.`}
        actions={<Segmented options={FILTERS} value={filter} onChange={setFilter} label="Filter" />}
      />
      <div className="panel rounded-[24px] p-2 sm:p-3">
        {events.length ? (
          <ol className="divide-y divide-ink/[0.05]">
            {events.map((e) => (
              <Row key={e.id} e={e} />
            ))}
          </ol>
        ) : (
          <Empty title={log.isLoading ? "Loading…" : "Nothing logged yet"} text="Decisions appear once a position is open and the keeper has checked it." />
        )}
        {(log.data?.length ?? 0) >= limit && (
          <button type="button" className="mx-auto my-3 block cursor-pointer text-[13px] text-muted hover:text-ink" onClick={() => setLimit((l) => Math.min(100, l + 50))}>
            Show more
          </button>
        )}
      </div>
    </>
  );
}

function Row({ e }: { e: Event }) {
  const [open, setOpen] = useState(false);
  const k = KIND[e.kind] ?? KIND.decision;
  const blocked = e.action === "blocked";
  const tone = e.action === "top_up" || e.action === "done" ? "sky" : blocked || e.action === "failed" || e.action === "liquidated" ? "down" : e.action === "warn" ? "warn" : e.action === "hold" || e.action === "survived" ? "up" : k.tone;
  const d = e.data as { steps?: Step[]; txs?: TxRef[]; reasons?: string[]; inputs?: Record<string, unknown>; assessment?: Record<string, number | null>; shadowPct?: number; sourceChain?: string; confidential?: boolean; freesAt?: number };
  const block = blocked && d.reasons?.length ? explainBlock(d.reasons, { freesAt: typeof d.freesAt === "number" ? d.freesAt : null }) : null;
  const expandable = !!(d.steps?.length || d.inputs || d.reasons);
  const actionLabel = block ? block.label : e.action.replace("_", " ");
  const summary = block ? block.summary : d.reasons?.[0] ? d.reasons.join(" ") : null;
  return (
    <li className="px-2 py-3 sm:px-3">
      <button type="button" onClick={() => expandable && setOpen((o) => !o)} className={`flex w-full min-w-0 items-start gap-3 text-left ${expandable ? "cursor-pointer" : "cursor-default"}`}>
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-well text-ink/70">
          <Icon name={k.icon} size={16} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 text-[14.5px] tracking-[-0.015em]">{e.title}</span>
            <Pill tone={tone}>{actionLabel}</Pill>
            {d.shadowPct ? <Pill tone="sky" icon="eye">shadow {d.shadowPct}%</Pill> : null}
            {d.sourceChain ? <Pill tone="neutral">{d.sourceChain}</Pill> : null}
            {d.confidential ? <Pill tone="neutral" icon="lock">Confidential</Pill> : null}
          </span>
          {summary && <span className="mt-0.5 block text-[12.5px] leading-snug break-words text-muted">{summary}</span>}
          <TxLinks txs={d.txs} />
        </span>
        <span className="shrink-0 text-[12px] text-muted">{time(e.at)}</span>
        {expandable && <Icon name="caret" size={14} className={`mt-1 text-ink/40 transition-transform ${open ? "rotate-180" : ""}`} />}
      </button>
      {open && (
        <div className="mt-3 ml-11 grid gap-3">
          {block && (
            <div className="rounded-2xl bg-down/10 px-4 py-3">
              <div className="text-[13px] text-down">Why it was blocked</div>
              <p className="mt-1 text-[13.5px] leading-snug text-ink">{block.why}</p>
            </div>
          )}
          <div className="grid gap-3 lg:grid-cols-2">
          {d.steps?.length ? (
            <div className="rounded-2xl bg-well px-4 py-3.5">
              <StepsReceipt steps={d.steps} />
            </div>
          ) : null}
          {d.inputs && (
            <div className="rounded-2xl bg-well px-4 py-3 text-[12.5px]">
              <div className="mb-2 text-[13px]">Inputs (re-derivable)</div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
                <KV k="Price used" v={price(d.inputs.price as number)} />
                <KV k="CoinGecko price" v={price(d.inputs.coingeckoPrice as number)} />
                <KV k="σ per √min" v={num(d.inputs.sigma as number, 5)} />
                <KV k="σ 1h" v={pct(d.inputs.vol1hPct as number, 2)} />
                <KV k="Liquidity grade" v={`${(d.inputs.liquidityGrade as string) ?? "major"}${d.inputs.liquidityMultiplier ? ` ×${d.inputs.liquidityMultiplier}` : ""}`} />
                {d.inputs.dexGapPct != null ? <KV k="vs aggregate" v={`${Number(d.inputs.dexGapPct).toFixed(2)}%`} /> : null}
                {d.inputs.dexGapCrossPct != null ? <KV k="Cross-pool gap" v={`${Number(d.inputs.dexGapCrossPct).toFixed(2)}%`} /> : null}
                <KV k="Funding / day" v={usd(d.inputs.fundingPerDay as number)} />
                <KV k="Maint. ratio" v={pct((d.inputs.mmr as number) * 100, 2)} />
                <KV k="Margin" v={usd(d.inputs.margin as number)} />
                <KV k="Size × entry" v={`${num(d.inputs.size as number, 2)} × ${price(d.inputs.entry as number)}`} />
                <KV k="On-chain collateral" v={usd(d.inputs.collateralOnChain as number)} />
              </dl>
              {d.assessment && (
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-ink/[0.06] pt-2">
                  <KV k="Health" v={num(d.assessment.health, 1)} />
                  <KV k="Liq. odds" v={pct((d.assessment.liqProbability ?? 0) * 100, 1)} />
                  <KV k="Liquidation" v={price(d.assessment.liquidationPrice)} />
                  <KV k="Trigger" v={price(d.assessment.triggerPrice)} />
                </dl>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] text-muted">Margin source: {String(d.inputs.marginSource)}. {typeof d.sourceChain === "string" ? <>Source chain: {String(d.sourceChain)}.</> : null} <CoinGeckoMark text="" /></div>
            </div>
          )}
          </div>
        </div>
      )}
    </li>
  );
}

const KV = ({ k, v }: { k: string; v: string }) => (
  <>
    <dt className="truncate text-muted">{k}</dt>
    <dd className="truncate text-right tabular-nums">{v}</dd>
  </>
);
