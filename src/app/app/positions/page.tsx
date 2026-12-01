"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useOpenModal } from "@/components/app-shell";
import { ACTION_LABEL, ACTION_TONE, HealthBar, Pill, SectionCard } from "@/components/kit";
import { PageHead } from "@/components/page-head";
import { PositionPanel, pnlOf } from "@/components/position-panel";
import { Icon } from "@/components/ui/icons";
import { Button, Empty } from "@/components/ui/ui";
import { useViewed } from "@/components/viewed";
import { useAccount } from "@/lib/api";
import { num, price, time, usd } from "@/lib/format";
import { useKedgeWallet } from "@/lib/solana-client";
import type { Position } from "@/lib/types";

export default function Positions() {
  const { wallet, isDemo } = useViewed();
  const acct = useAccount(wallet);
  const open = useOpenModal();
  const [sel, setSel] = useState<number | null>(null);
  const rows = acct.data?.positions ?? [];
  const live = rows.filter((p) => p.closed_at === null);
  const closed = rows.filter((p) => p.closed_at !== null);
  const current = live.find((p) => p.id === sel) ?? live[0];
  return (
    <>
      <PageHead
        title="Positions"
        sub="Velocity devnet's price feed is stale, so a position here is a paper trade at the live CoinGecko price, backed by your real dUSDT. Kedge tracks it and every top-up still lands on chain."
        actions={!isDemo && <Button variant="primary" icon="plus" onClick={() => open(acct.data?.delegateOk ? "open" : "setup")}>{acct.data?.delegateOk ? "Open position" : "Set up guard"}</Button>}
      />
      {live.length ? (
        <div className="grid gap-5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {live.map((p) => (
              <PositionTile key={p.id} p={p} active={p.id === current?.id} onClick={() => setSel(p.id)} trigger={acct.data!.guard.triggerHealth} warn={acct.data!.guard.warnHealth} canClose={!isDemo} />
            ))}
          </div>
          {current && acct.data && (
            <SectionCard title={`${current.market} ${current.side}`} icon="position">
              <PositionPanel p={current} guard={acct.data.guard} topUps={acct.data.topUps} />
            </SectionCard>
          )}
        </div>
      ) : (
        <div className="panel rounded-[24px] p-5">
          <Empty
            title="No open positions"
            text={isDemo
              ? "The demo position reopens automatically on the next keeper check."
              : "Open a paper position at the live CoinGecko price. Velocity devnet's price feed is stale, so the trade is paper, but it is backed by your real dUSDT and the keeper will guard it."}
            action={!isDemo ? (
              <Button variant="primary" icon="plus" onClick={() => open(acct.data?.delegateOk ? "open" : "setup")}>
                {acct.data?.delegateOk ? "Open position" : "Set up guard"}
              </Button>
            ) : undefined}
          />
        </div>
      )}
      {closed.length > 0 && (
        <SectionCard title="Closed" icon="clock" className="mt-5">
          <div className="scrollbar-none -mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[620px] text-[13px]">
              <thead>
                <tr className="text-left text-[12px] text-muted">
                  <th className="pb-2 font-normal">Market</th>
                  <th className="pb-2 font-normal">Opened</th>
                  <th className="pb-2 text-right font-normal">Entry</th>
                  <th className="pb-2 text-right font-normal">Exit</th>
                  <th className="pb-2 text-right font-normal">PnL</th>
                  <th className="pb-2 text-right font-normal">Why</th>
                </tr>
              </thead>
              <tbody>
                {closed.map((p) => {
                  const pnl = p.close_price ? pnlOf(p, p.close_price) : null;
                  return (
                    <tr key={p.id} className="border-t border-ink/[0.05]">
                      <td className="py-2.5">{p.market} {p.side}</td>
                      <td className="py-2.5 text-muted">{time(p.opened_at)}</td>
                      <td className="py-2.5 text-right tabular-nums">{price(p.entry)}</td>
                      <td className="py-2.5 text-right tabular-nums">{price(p.close_price)}</td>
                      <td className={`py-2.5 text-right tabular-nums ${(pnl ?? 0) >= 0 ? "text-up" : "text-down"}`}>{usd(pnl)}</td>
                      <td className="py-2.5 text-right">{p.close_reason === "liquidated" ? <Pill tone="down">liquidated</Pill> : <Pill>closed</Pill>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </>
  );
}

function PositionTile({ p, active, onClick, trigger, warn, canClose }: { p: Position; active: boolean; onClick: () => void; trigger: number; warn: number; canClose: boolean }) {
  const qc = useQueryClient();
  const { signAction } = useKedgeWallet();
  const [busy, setBusy] = useState(false);
  const a = p.live?.assessment;
  const pnl = p.live ? pnlOf(p, p.live.price) : null;
  const close = async () => {
    setBusy(true);
    try {
      await signAction("close-position", { id: p.id }, "/api/positions");
      await qc.invalidateQueries({ queryKey: ["account"] });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => e.key === "Enter" && onClick()}
      className={`panel cursor-pointer rounded-[20px] p-4 transition-shadow ${active ? "ring-2 ring-sky" : ""}`}
    >
      <div className="flex items-center gap-2">
        <span className="text-[16px] tracking-[-0.02em]">{p.market}</span>
        <Pill tone={p.side === "long" ? "up" : "down"}>{p.side} {num((p.size * p.entry) / p.margin, 1)}×</Pill>
        {p.live && <Pill tone={ACTION_TONE[p.live.decision.action]}>{ACTION_LABEL[p.live.decision.action]}</Pill>}
        {canClose && (
          <button type="button" disabled={busy} onClick={(e) => { e.stopPropagation(); void close(); }} aria-label="Close position" title="Close position (signed message)" className="ml-auto grid h-7 w-7 cursor-pointer place-items-center rounded-full text-ink/45 hover:bg-ink/[0.05] hover:text-ink disabled:opacity-40">
            <Icon name="x" size={15} />
          </button>
        )}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
        <div><div className="text-muted">Margin</div><div className="tabular-nums text-[14px]">{usd(p.margin)}</div></div>
        <div><div className="text-muted">PnL</div><div className={`tabular-nums text-[14px] ${(pnl ?? 0) >= 0 ? "text-up" : "text-down"}`}>{usd(pnl)}</div></div>
        <div><div className="text-muted">Liq.</div><div className="tabular-nums text-[14px] text-down">{price(a?.liquidationPrice)}</div></div>
      </div>
      <HealthBar className="mt-3" health={a?.health ?? 100} trigger={trigger} warn={warn} />
    </div>
  );
}
