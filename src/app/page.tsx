"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
import { HeroChart } from "@/components/hero-chart";
import { TxLinks } from "@/components/kit";
import { ThemeToggle } from "@/components/theme-toggle";
import { Icon, type IconName } from "@/components/ui/icons";
import { Button } from "@/components/ui/ui";
import { CoinGeckoMark } from "@/components/coingecko-mark";
import { MarketRead } from "@/components/market-read";
import { PhoenixLink, PhoenixMark, VelocityLink, VelocityMark } from "@/components/venue-mark";
import { useMarkets, useStatus } from "@/lib/api";
import { ago, compactUsd, num, pct, price } from "@/lib/format";
import { PROOFS } from "@/lib/proofs";
import type { MarketRow } from "@/lib/types";

const tx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

export default function Landing() {
  const status = useStatus();
  const markets = useMarkets();
  const s = status.data;
  return (
    <div className="trade-grid min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-ink/[0.06] bg-paper/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-5">
          <Link href="/" aria-label="Kedge home">
            <Brand size={28} text="text-[22px]" />
          </Link>
          <nav className="hidden items-center gap-1 text-[14px] text-ink/60 md:flex">
            {[["#problem", "Problem"], ["#venues", "Works with"], ["#market", "How Kedge reads the market"], ["#how", "How it works"], ["#trust", "Trust"], ["#live", "Live data"]].map(([h, l]) => (
              <a key={h} href={h} className="rounded-full px-3 py-1.5 hover:bg-ink/[0.04] hover:text-ink">{l}</a>
            ))}
            <Link href="/app/docs" className="rounded-full px-3 py-1.5 hover:bg-ink/[0.04] hover:text-ink">Docs</Link>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Button href="/app" variant="primary" iconRight="arrow-right">Open app</Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-5">
        {/* Hero */}
        <section className="grid items-center gap-10 pt-14 pb-12 lg:grid-cols-[1fr_1.05fr] lg:pt-20">
          <div className="rise-in">
            <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-[12.5px] text-ink/70 ring-1 ring-inset ring-ink/[0.08]">
              <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-up" /> Velocity on Solana devnet · Phoenix on mainnet
            </span>
            <h1 className="mt-5 text-[44px] leading-[46px] tracking-[-0.055em] sm:text-[58px] sm:leading-[58px]">
              Long-tail perps liquidate in minutes. <span className="text-ink/40">Kedge gets margin there first.</span>
            </h1>
            <p className="mt-5 max-w-[52ch] text-[16.5px] leading-[25px] text-ink/65">
              A liquidation guard for memecoin and new-listing perps on <VelocityLink>Velocity</VelocityLink> and <PhoenixLink>Phoenix</PhoenixLink>, two Solana perp exchanges. It reads CoinGecko price, volatility and Solana pool depth every 15 seconds, and when the odds of liquidation climb it pulls USDC from your wallet — your funds, your wallet, one capped signature — through NEAR Intents. On testnet that top-up runs on <TidepoolLink />. The shared testnet reserve is only a labelled demo fallback.
            </p>
            <div className="mt-7 flex flex-wrap gap-2.5">
              <Button href="/app" variant="primary" size="lg" icon="play">See the live demo</Button>
              <Button href="/app/replay" size="lg" icon="replay">Replay a crash</Button>
              <Button href="/app/docs" size="lg" variant="ghost" icon="docs">How it works</Button>
            </div>
          </div>
          <div className="panel rise-in rounded-[28px] p-4 sm:p-5" style={{ animationDelay: "120ms" }}>
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="flex items-center gap-2 text-[14px]">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-well text-[11px] font-semibold">FC</span> FARTCOIN-PERP · Long 5×
              </span>
              <span className="rounded-full bg-tail/15 px-2.5 py-0.5 text-[12px] text-tail-ink">guarded</span>
            </div>
            <HeroChart />
            <p className="px-1 pt-1 text-[12px] text-muted">Illustration. The real one runs on the demo account and on recorded crashes.</p>
          </div>
        </section>

        {/* Live strip */}
        <section className="grid grid-cols-2 gap-2.5 md:grid-cols-5" aria-label="Live status">
          <Strip icon="robot" label="Keeper" value={s ? `cycle ${s.keeper.cycles}` : "…"} sub={s ? `last ${ago(s.keeper.lastCycle)}` : ""} live />
          <Strip icon="pulse" label="Markets watched" value={markets.data ? String(markets.data.length) : "…"} sub="3 majors + long tail" />
          <Strip icon="bridge" label="Top-up reserve" value={s ? `${num(s.treasury.reserveUsdc, 0)} USDC` : "…"} sub="Tidepool source chains" />
          <Strip icon="bolt" label="Recent top-ups" value={s ? String(s.recentTopUps.filter((t) => t.status === "done").length) : "…"} sub="with receipts" />
          <Strip icon="live" label="CoinGecko calls" value={s ? num(s.coingeckoCalls, 0) : "…"} sub="since boot, cached" />
        </section>

        {/* Venues */}
        <Block id="venues" kicker="Works with" title="A guard for Velocity and for Phoenix.">
          <div className="grid gap-3 md:grid-cols-2">
            <article className="panel flex flex-col rounded-[22px] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <VelocityMark />
                <span className="inline-flex items-center gap-1.5 rounded-full bg-up/10 px-2.5 py-0.5 text-[12px] text-up ring-1 ring-inset ring-up/20">
                  <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-up" /> Live on Solana devnet
                </span>
              </div>
              <h3 className="mt-5 text-[20px] tracking-[-0.03em]">Try the live top-up here.</h3>
              <p className="mt-2 flex-1 text-[14px] leading-[21px] text-ink/65">
                On <VelocityLink>Velocity</VelocityLink> you can run the full guard today: connect a wallet, set a cap, and the keeper adds margin for real, as a deposit-only delegate. This is the path to try now.
              </p>
              <Link href="/app" className="mt-4 inline-flex items-center gap-1 text-[13px] text-sky-ink hover:underline">
                Open the Velocity demo <Icon name="arrow-right" size={13} />
              </Link>
            </article>
            <article className="panel flex flex-col rounded-[22px] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <PhoenixMark />
                <span className="inline-flex items-center gap-1.5 rounded-full bg-tail/15 px-2.5 py-0.5 text-[12px] text-tail-ink ring-1 ring-inset ring-tail/25">
                  Mainnet watch · dry run
                </span>
              </div>
              <h3 className="mt-5 text-[20px] tracking-[-0.03em]">Watch live Phoenix positions.</h3>
              <p className="mt-2 flex-1 text-[14px] leading-[21px] text-ink/65">
                On <PhoenixLink>Phoenix</PhoenixLink> Kedge watches live mainnet margin, markets and funding, and shows a zero-spend dry run of what the guard would do. A Kedge program for Phoenix is built on Phoenix&apos;s official SDK and tested with Phoenix&apos;s official test fixtures. Phoenix has no public perps testnet, so top-ups there are shown as a dry run.
              </p>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
                <Link href="/app/phoenix" className="inline-flex items-center gap-1 text-[13px] text-sky-ink hover:underline">
                  Phoenix watch <Icon name="arrow-right" size={13} />
                </Link>
                <Link href="/app/mainnet" className="inline-flex items-center gap-1 text-[13px] text-sky-ink hover:underline">
                  Mainnet dry run <Icon name="arrow-right" size={13} />
                </Link>
              </div>
            </article>
          </div>
        </Block>

        {/* Problem */}
        <Block id="problem" kicker="The problem" title="On thin markets, the move beats the human.">
          <div className="grid gap-3 md:grid-cols-3">
            <Card icon="trend-down" title="10–30% in an hour" body="Memecoin perps routinely drop that far in a single candle. At 5× a 20% move is the whole margin." />
            <Card icon="faucet" title="Thin pools move first" body="Long-tail prices come from a few Orca, Meteora and Raydium pools. A single sell can gap the oracle past your stop." />
            <Card icon="clock" title="Margin sits on the wrong chain" body="Your spare USDC can sit in an EVM wallet on Ethereum, Base or Arbitrum. Bridging by hand takes longer than the liquidation. You approve a cap once; Kedge moves it for you while you are away." />
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <Fact big="14 → 5" text="Liquidations of a FARTCOIN 5× long over the last 60 days, opened every 12 hours: without a guard, then with Kedge's rules. Hourly CoinGecko history." href="/app/backtest" cta="Run the backtest" />
            <Fact big="Survived" text="The 10 Oct 2025 crash replayed on 5-minute Raydium candles: the unguarded FARTCOIN long is liquidated, the guarded one isn't. Top-ups can run for real during the replay." href="/app/replay" cta="Replay it" />
          </div>
        </Block>

        <Block id="market" kicker="How Kedge reads the market" title="Every CoinGecko signal has a job in decide().">
          <MarketRead />
        </Block>

        {/* How */}
        <Block id="how" kicker="How it works" title="Signals in, margin out, receipts for every hop.">
          <ol className="grid gap-3 md:grid-cols-4">
            {([
              { icon: "pulse" as const, title: "CoinGecko signals", body: "Aggregate price versus each Orca, Meteora and Raydium pool, depth, 15-minute trade flow, OHLC-history volatility and Phoenix funding — all of it feeds decide()." },
              { icon: "overview" as const, title: "Odds, not just health", body: "Health and the chance price touches your liquidation within an hour, with volatility scaled up for thin pools." },
              { icon: "bridge" as const, title: "Your funds, one capped signature", body: <>Approve a cap once, in your EVM wallet (bridged through <TidepoolLink />, with an optional confidential mode that hides which wallet paid) or in your Solana wallet (dUSDT straight into Velocity). While you are away the keeper can only pull up to that cap and your daily limit, into your Velocity account. It can never withdraw. The shared testnet reserve is a labelled demo fallback.</> },
              { icon: "shield" as const, title: "Margin lands", body: <>On <VelocityLink>Velocity</VelocityLink>, the keeper deposits it into your account as a deposit-only delegate. On <PhoenixLink>Phoenix</PhoenixLink>, the same decision is shown as a dry run against live mainnet positions.</> },
            ]).map(({ icon, title, body }, i) => (
              <li key={typeof title === "string" ? title : i} className="panel relative rounded-[22px] p-5">
                <div className="flex items-center justify-between">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-ink text-on-ink">
                    <Icon name={icon} size={20} />
                  </span>
                  <span className="text-[13px] text-muted tabular-nums">0{i + 1}</span>
                </div>
                <div className="mt-4 text-[17px] tracking-[-0.025em]">{title}</div>
                <p className="mt-1 text-[13.5px] leading-5 text-ink/65">{body}</p>
              </li>
            ))}
          </ol>
        </Block>

        {/* Trust */}
        <Block id="trust" kicker="Trust" title="It can add margin. That's all it can do.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card icon="key" title="Deposit-only delegate" body="Velocity's program lets a delegate deposit but refuses withdrawals. Kedge never trades with it." link={{ href: tx(PROOFS.refusedWithdraw), label: "See a refused withdraw" }} />
            <Card icon="lock" title="Capped allowance" body="You set max per top-up and a 24-hour cap (≤ 200). The keeper checks both before quoting." link={{ href: "/app/docs#allowance", label: "How the cap works" }} />
            <Card icon="log" title="Every decision logged" body="Each check stores its inputs; each top-up stores four steps with explorer links." link={{ href: "/app/log", label: "Open the log" }} />
            <Card icon="x-circle" title="Revoke in one tx" body="Set the delegate back to none and the program rejects anything Kedge sends." link={{ href: "/app/docs#revoke", label: "How to revoke" }} />
          </div>
          <div className="mt-3 flex items-start gap-2.5 rounded-2xl bg-tail/[0.09] px-4 py-3 text-[13px] leading-5 text-ink/75 ring-1 ring-inset ring-tail/25">
            <Icon name="info" size={16} className="mt-0.5 text-tail-ink" />
            <span>
              Testnet build: positions are paper, opened at live CoinGecko prices and margined by your real Velocity collateral, because Velocity devnet refuses fills while its oracle is stale (<a className="underline" href={tx(PROOFS.staleOracle)} target="_blank" rel="noreferrer">proof</a>). Account, delegate, top-ups and deposits are real transactions. <Link className="underline" href="/app/docs#real">Full list</Link>.
            </span>
          </div>
        </Block>

        {/* Live */}
        <Block id="live" kicker="Live data" title="What the keeper sees right now." aside={<span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted"><CoinGeckoMark /> · <a className="underline" href="/app/data">See which endpoints feed each decision</a></span>}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(markets.data ?? Array.from({ length: 8 }, () => null)).map((m, i) => (m ? <MarketCard key={m.id} m={m} /> : <div key={i} className="panel h-[188px] animate-pulse rounded-[22px]" />))}
          </div>
          <div className="mt-3 panel rounded-[22px] p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-2 text-[16px] tracking-[-0.02em]"><Icon name="bolt" size={18} /> Latest top-ups</span>
              <Link href="/app/log" className="text-[13px] text-muted hover:text-ink">All receipts →</Link>
            </div>
            {s && s.recentTopUps.length === 0 && <p className="text-[13px] text-muted">None yet. Start a replay to watch one happen.</p>}
            <ul className="divide-y divide-ink/[0.05]">
              {s?.recentTopUps.slice(0, 4).map((t) => (
                <li key={t.id} className="flex flex-col gap-1.5 py-2.5 md:flex-row md:items-center md:gap-4">
                  <span className="w-28 shrink-0 text-[14px] tabular-nums">+{num(t.amount, 2)} dUSDT</span>
                  <span className={`w-16 shrink-0 text-[12px] ${t.status === "done" ? "text-up" : t.status === "failed" ? "text-down" : "text-tail-ink"}`}>{t.status}</span>
                  <span className="w-24 shrink-0 text-[12px] text-muted">{ago(t.started_at)}</span>
                  <span className="min-w-0 flex-1"><TxLinks txs={t.steps.flatMap((st) => st.txs ?? [])} /></span>
                </li>
              ))}
            </ul>
          </div>
        </Block>

        {/* CTA */}
        <section className="my-16 overflow-hidden rounded-[28px] bg-ink p-8 text-on-ink sm:p-12">
          <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
            <div>
              <h2 className="text-[32px] leading-9 tracking-[-0.045em]">Try it with a test wallet.</h2>
              <p className="mt-2 max-w-[56ch] text-[15px] leading-[22px] opacity-70">On Velocity, connect Phantom or Solflare on devnet, claim test dUSDT, set up the guard and open a paper long — the keeper top-ups are real. On Phoenix, switch the app to Mainnet for a zero-spend dry run on live positions.</p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link href="/app" className="inline-flex h-12 items-center gap-2 rounded-full bg-paper px-6 text-[15px] text-ink hover:opacity-90">Open app <Icon name="arrow-right" size={16} /></Link>
              <Link href="/app/docs" className="inline-flex h-12 items-center gap-2 rounded-full px-5 text-[15px] ring-1 ring-inset ring-on-ink/25 hover:bg-on-ink/10">Read the docs</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-ink/[0.06]">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-5 py-8 text-[13px] text-muted md:flex-row md:items-center md:justify-between">
          <Brand size={22} text="text-[17px]" />
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <CoinGeckoMark />
            <VelocityMark />
            <PhoenixMark />
            <span>NEAR Intents on testnet via <TidepoolLink className="text-inherit" /></span>
            <a className="hover:text-ink" href="/llms.txt">llms.txt</a>
            <span>Velocity top-ups are on testnet. Phoenix is watched on mainnet, read-only. Not financial advice.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Block({ id, kicker, title, aside, children }: { id: string; kicker: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 pt-16">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="text-[13px] text-sky-ink">{kicker}</div>
          <h2 className="mt-1 text-[30px] leading-9 tracking-[-0.045em] sm:text-[36px] sm:leading-10">{title}</h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
function Card({ icon, title, body, link }: { icon: IconName; title: string; body: string; link?: { href: string; label: string } }) {
  const ext = link?.href.startsWith("http");
  return (
    <div className="panel flex flex-col rounded-[22px] p-5">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-well text-ink/75"><Icon name={icon} size={20} /></span>
      <div className="mt-4 text-[17px] tracking-[-0.025em]">{title}</div>
      <p className="mt-1 flex-1 text-[13.5px] leading-5 text-ink/65">{body}</p>
      {link && (
        <a href={link.href} target={ext ? "_blank" : undefined} rel={ext ? "noreferrer" : undefined} className="mt-3 inline-flex items-center gap-1 text-[13px] text-sky-ink hover:underline">
          {link.label} <Icon name={ext ? "external" : "arrow-right"} size={13} />
        </a>
      )}
    </div>
  );
}
function Fact({ big, text, href, cta }: { big: string; text: string; href: string; cta: string }) {
  return (
    <div className="panel flex flex-col gap-3 rounded-[22px] p-5 sm:flex-row sm:items-center sm:gap-6">
      <div className="shrink-0 text-[38px] leading-none tracking-[-0.05em] tabular-nums">{big}</div>
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] leading-5 text-ink/65">{text}</p>
        <Link href={href} className="mt-2 inline-flex items-center gap-1 text-[13px] text-sky-ink hover:underline">{cta} <Icon name="arrow-right" size={13} /></Link>
      </div>
    </div>
  );
}
function Strip({ icon, label, value, sub, live }: { icon: IconName; label: string; value: string; sub: string; live?: boolean }) {
  return (
    <div className="panel rounded-[18px] px-4 py-3">
      <div className="flex items-center gap-1.5 text-[12px] text-muted">
        <Icon name={icon} size={14} /> {label} {live && <span className="pulse-dot ml-auto h-1.5 w-1.5 rounded-full bg-up" />}
      </div>
      <div className="mt-1 text-[18px] tracking-[-0.02em] tabular-nums">{value}</div>
      <div className="text-[11.5px] text-muted">{sub}</div>
    </div>
  );
}
function MarketCard({ m }: { m: MarketRow }) {
  const g = m.signals;
  const grade = g?.liquidity?.grade;
  return (
    <Link href="/app" className="panel group rounded-[22px] p-4 transition-transform hover:-translate-y-0.5">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />
          <span className="text-[15px] tracking-[-0.02em]">{m.name}</span>
          {m.longTail && <span className="rounded-full bg-tail/15 px-1.5 py-px text-[10.5px] text-tail-ink">long tail</span>}
        </span>
        <span className={`text-[12.5px] tabular-nums ${g && g.change24h < 0 ? "text-down" : "text-up"}`}>{g ? pct(g.change24h, 1, true) : ""}</span>
      </div>
      <div className="mt-2 text-[24px] tracking-[-0.035em] tabular-nums">{g ? price(g.price) : "–"}</div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12px]">
        <dt className="text-muted">1h volatility</dt>
        <dd className="text-right tabular-nums">{g?.vol1hPct != null ? pct(g.vol1hPct) : "–"}</dd>
        <dt className="text-muted">Pool depth</dt>
        <dd className="text-right tabular-nums">
          {g?.liquidity ? compactUsd(g.liquidity.depthUsd) : "–"} {grade && <span className={`ml-1 rounded px-1 ${grade === "A" ? "bg-up/10 text-up" : grade === "D" ? "bg-down/10 text-down" : "bg-tail/15 text-tail-ink"}`}>{grade}</span>}
        </dd>
        <dt className="text-muted">Funding / h</dt>
        <dd className="text-right tabular-nums">{g?.fundingRatePct != null ? pct(g.fundingRatePct, 4) : "–"}</dd>
        <dt className="text-muted">Max leverage</dt>
        <dd className="text-right tabular-nums">{g ? `${g.maxLeverage}×` : "–"}</dd>
      </dl>
    </Link>
  );
}

const TIDEPOOL_URL = "https://www.usetidepool.tech";
/** Every visible "Tidepool" mention on the landing page links here. */
function TidepoolLink({ className = "" }: { className?: string }) {
  return (
    <a href={TIDEPOOL_URL} target="_blank" rel="noopener" className={`underline decoration-ink/25 underline-offset-[3px] hover:text-ink hover:decoration-ink/50 ${className}`}>
      Tidepool
    </a>
  );
}
