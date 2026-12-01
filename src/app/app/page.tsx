"use client";

import Link from "next/link";
import { CoinGeckoMark } from "@/components/coingecko-mark";
import { useOpenModal } from "@/components/app-shell";
import { Addr, SectionCard, Stat } from "@/components/kit";
import { MarketTable } from "@/components/market-table";
import { PageHead } from "@/components/page-head";
import { PositionPanel } from "@/components/position-panel";
import { DemoShadowControl } from "@/components/shadow-control";
import { TopUpCard } from "@/components/topup-card";
import { Button, Empty } from "@/components/ui/ui";
import { useViewed } from "@/components/viewed";
import { useAccount, useStatus } from "@/lib/api";
import { num, solAddr, usd } from "@/lib/format";

export default function Overview() {
  const { wallet, isDemo } = useViewed();
  const acct = useAccount(wallet);
  const status = useStatus();
  const open = useOpenModal();
  const a = acct.data;
  const live = a?.positions.filter((p) => p.closed_at === null) ?? [];
  const first = live[0];
  return (
    <>
      <PageHead
        title="Overview"
        sub={isDemo ? "The demo account, live: CoinGecko prices every 15 seconds, real Velocity collateral, real cross-chain top-ups." : "Your guarded account. Every check uses live CoinGecko data; every top-up leaves receipts."}
        actions={wallet && <Addr value={wallet} href={solAddr(wallet)} />}
      />
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
        <Stat icon="coins" label="Velocity collateral" value={a ? usd(a.velocity.collateral) : "–"} sub={a?.velocity.exists ? "on-chain, dUSDT" : "no account yet"} />
        <Stat icon="stack" label="Allocated to positions" value={a ? usd(a.allocated) : "–"} sub={a ? `${usd(a.free)} free` : "–"} />
        <Stat icon="shield" label="Guard" value={a ? (a.delegateOk ? (a.guard.enabled ? "On" : "Paused") : "No delegate") : "–"} tone={a ? (a.delegateOk ? "up" : "warn") : undefined} sub={a ? `trigger < ${a.guard.triggerHealth} health` : "–"} />
        <Stat icon="bolt" label="Top-ups, 24h" value={a ? `${num(a.spent24h)} / ${a.guard.dailyCap}` : "–"} sub={a ? `max ${a.guard.maxTopUp} each` : "–"} />
        <Stat icon="bridge" label="NEAR reserve" value={status.data?.treasury.reserveUsdc !== null && status.data ? usd(status.data.treasury.reserveUsdc) : "–"} sub="test USDC, source chain" />
      </div>

      <div className="mt-5 grid gap-5">
        <SectionCard
          title={first ? `Guarding ${first.market} ${first.side}` : "No open position"}
          icon="position"
          actions={live.length > 1 ? <Link href="/app/positions" className="text-[13px] text-muted hover:text-ink">All {live.length} positions →</Link> : undefined}
        >
          {first && a ? (
            <PositionPanel p={first} guard={a.guard} topUps={a.topUps} />
          ) : (
            <Empty
              title={isDemo ? "The demo position opens on the next keeper check" : "Nothing to guard yet"}
              text={isDemo ? "Give it a few seconds." : "Set up your guard, then open a paper position on a long-tail market."}
              action={!isDemo && <Button variant="primary" icon={a?.delegateOk ? "plus" : "shield"} onClick={() => open(a?.delegateOk ? "open" : "setup")}>{a?.delegateOk ? "Open position" : "Set up guard"}</Button>}
            />
          )}
        </SectionCard>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <SectionCard title="Markets" icon="pulse" actions={<CoinGeckoMark className="text-[12px]" />}>
            <MarketTable />
          </SectionCard>
          <div className="space-y-5">
            {isDemo && a && <DemoShadowControl current={a.guard.shadowPct} />}
            <SectionCard title="Latest top-up" icon="bolt" actions={<Link href="/app/log" className="text-[13px] text-muted hover:text-ink">Log →</Link>}>
              {a?.topUps[0] ? <TopUpCard t={a.topUps[0]} /> : <p className="text-[13.5px] text-muted">None yet. When the guard fires, every hop shows up here with its transaction.</p>}
            </SectionCard>
          </div>
        </div>
      </div>
    </>
  );
}
