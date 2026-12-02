"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Addr, HealthBar, Pill, SectionCard, Stat } from "@/components/kit";
import { PageHead } from "@/components/page-head";
import { inputCls } from "@/components/ui/extra";
import { Icon } from "@/components/ui/icons";
import { Button, Empty, StatusNote } from "@/components/ui/ui";
import { CoinGeckoMark } from "@/components/coingecko-mark";
import { PhoenixLink, PhoenixMark, VelocityLink } from "@/components/venue-mark";
import { api } from "@/lib/api";
import { compactUsd, pct, price, riskLabel, usd } from "@/lib/format";

type PhxPosition = { symbol: string; name: string; side: "long" | "short"; notional: number; entry: number; liquidationPrice: number | null; maintenance: number; coingeckoId: string | null; coingeckoPrice: number | null; distancePct: number | null };
type PhxAccount = { authority: string; subaccount: number; equity: number; maintenance: number; unrealizedPnl: number; health: number; riskState: string; riskTier: string; positions: PhxPosition[] };

const EXAMPLE = "GAWeZrGTaW76ZKCBpi4FtVvwUUiP6u8JCuxwjBumAvrV";

export default function PhoenixPage() {
  const { publicKey } = useWallet();
  const mine = publicKey?.toBase58() ?? null;
  const [input, setInput] = useState(EXAMPLE);
  const [authority, setAuthority] = useState(EXAMPLE);
  // Prefill with the connected Solana wallet when there is one.
  useEffect(() => {
    if (!mine) return;
    setInput(mine);
    setAuthority(mine);
  }, [mine]);
  const q = useQuery({ queryKey: ["phoenix", authority], queryFn: () => api<{ accounts: PhxAccount[] }>(`/api/phoenix/${authority}`), refetchInterval: 20_000 });
  // Only subaccounts with at least one open position.
  const open = q.data?.accounts.filter((a) => a.positions.length > 0) ?? [];
  return (
    <>
      <PageHead
        title="Phoenix watch"
        sub="Phoenix is a Solana perp DEX by Ellipsis Labs. It runs on mainnet only, so this page is read-only: any trader's live margin from Phoenix's public API, each market priced by CoinGecko. No keys, no signing, nothing moves. Kedge's top-ups run on Velocity devnet today. On mainnet, Phoenix would be guarded by Kedge's guard program, shown below. It isn't deployed yet."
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
      <p className="mt-2 px-1 text-[12px] text-muted">{mine && authority === mine ? "Showing your connected wallet." : "The default is an active trader picked from Phoenix's public fills feed, just to show the view."}{mine && authority !== mine && <> <button type="button" className="underline decoration-ink/25 underline-offset-[3px] hover:text-ink" onClick={() => { setInput(mine); setAuthority(mine); }}>Use my wallet</button></>}</p>
      {q.error && <StatusNote tone="err" className="mt-4">{(q.error as Error).message}</StatusNote>}
      <div className="mt-5 space-y-5">
        {q.data && open.length === 0 && <div className="panel rounded-[24px] p-5"><Empty title="No open positions on this account." text="Paste another Phoenix trader address to watch it." /></div>}
        {open.map((a) => (
          <SectionCard key={a.subaccount} title={<span className="flex items-center gap-2">Subaccount {a.subaccount} <Pill tone={a.riskState === "healthy" ? "up" : "warn"}>{riskLabel(a.riskState)}</Pill></span>} icon="phoenix" actions={<Addr value={a.authority} href={`https://solscan.io/account/${a.authority}`} />}>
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
        <GuardOnPhoenix account={open[0] ?? null} />
        <div className="rounded-2xl bg-well px-4 py-3 text-[12.5px] leading-[18px] text-muted">
          <Icon name="info" size={14} className="mr-1 inline" /> Why read-only: Phoenix has no devnet or testnet, and Kedge doesn't spend mainnet funds. The guard program is tested locally on LiteSVM against Phoenix's real programs. The same guard math (maintenance = initial margin × Phoenix's maintenance factor) margins Kedge's long-tail paper positions.
        </div>
      </div>
    </>
  );
}

const TOPUPS = [100, 250, 500] as const;
const healthAfter = (equity: number, maintenance: number, add: number) => (equity + add > 0 ? Math.max(0, 100 * (1 - maintenance / (equity + add))) : 0);

/** How Phoenix would be guarded on mainnet by programs/kedge-phoenix-guard. Not deployed. */
function GuardOnPhoenix({ account }: { account: PhxAccount | null }) {
  const [topup, setTopup] = useState<number>(250);
  const steps = [
    { title: "Open a guard", body: "One signature. The guard program registers a Phoenix account owned by its own address and makes your wallet the position authority, so you still trade as usual." },
    { title: "Fund the vault", body: "Send USDC to the guard vault and set a per-top-up cap and a daily cap." },
    { title: "Keeper tops up", body: "When the odds climb, the keeper moves USDC from your vault into your Phoenix margin, within your caps." },
    { title: "Only you withdraw", body: "The keeper can't withdraw, trade or change settings. Withdrawals need your signature and go only to your own account." },
  ];
  const needFor50 = account && account.maintenance > 0 ? Math.max(0, 2 * account.maintenance - account.equity) : null;
  return (
    <SectionCard title="Guard on Phoenix" icon="shield" actions={<Pill tone="warn">Not deployed</Pill>}>
      <ol className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.title} className="flex min-w-0 gap-3 rounded-2xl bg-well px-4 py-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-[12px] text-on-ink tabular-nums">{i + 1}</span>
            <div className="min-w-0">
              <div className="text-[14px] tracking-[-0.015em]">{s.title}</div>
              <div className="mt-0.5 text-[12.5px] leading-[18px] text-ink/70">{s.body}</div>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4 rounded-2xl p-4 ring-1 ring-inset ring-ink/[0.06]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[14px]">What margin you&apos;d get</div>
          <div className="flex gap-1.5" role="group" aria-label="Top-up size">
            {TOPUPS.map((t) => (
              <button key={t} type="button" onClick={() => setTopup(t)} aria-pressed={topup === t} className={`rounded-full px-3 py-1 text-[12.5px] tabular-nums ${topup === t ? "bg-ink text-on-ink" : "bg-well text-ink/70 hover:text-ink"}`}>
                +{usd(t)}
              </button>
            ))}
          </div>
        </div>
        {account ? (
          <div className="mt-3 grid grid-cols-2 gap-2.5 md:grid-cols-4">
            <Stat label="Portfolio value" value={usd(account.equity + topup)} sub={`now ${usd(account.equity)}`} />
            <Stat label="Health after" value={healthAfter(account.equity, account.maintenance, topup).toFixed(1)} sub={`now ${account.health.toFixed(1)}`} tone="up" />
            <Stat label="To reach health 50" value={needFor50 === null ? "—" : usd(needFor50)} sub={needFor50 === 0 ? "already above" : "in top-ups"} />
            <Stat label="Maintenance" value={usd(account.maintenance)} sub="stays the same" />
          </div>
        ) : (
          <p className="mt-2 text-[13px] text-muted">Watch an address with a Phoenix account to see how a top-up would change its health.</p>
        )}
        <p className="mt-3 text-[12px] leading-[17px] text-muted">Health is 100 × (1 − maintenance ÷ portfolio value), the same as above. A top-up raises portfolio value and leaves maintenance unchanged. The program is in <span className="font-mono">programs/kedge-phoenix-guard</span>. It is tested on LiteSVM against Phoenix&apos;s real programs and isn&apos;t deployed: a mainnet launch needs an audit and real funds.</p>
      </div>
    </SectionCard>
  );
}
