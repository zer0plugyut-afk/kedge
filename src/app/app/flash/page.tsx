"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Addr, HealthBar, Pill, SectionCard, Stat } from "@/components/kit";
import { PageHead } from "@/components/page-head";
import { CoinGeckoMark } from "@/components/coingecko-mark";
import { inputCls } from "@/components/ui/extra";
import { Icon } from "@/components/ui/icons";
import { Button, Empty, StatusNote } from "@/components/ui/ui";
import { api } from "@/lib/api";
import { ago, pct, price, usd } from "@/lib/format";
import { DEMO_FLASH_OWNER, FLASH_DEVNET_PROGRAM, PROOFS } from "@/lib/proofs";
import { useKedgeWallet } from "@/lib/solana-client";

type FlashPosition = { market: string; name: string; symbol: string; side: "long" | "short"; sizeUsd: number; size: number; entry: number; collateralUsd: number; price: number | null; coingeckoId: string | null; equity: number | null; maintenance: number | null; health: number | null; liquidationPrice: number | null; distancePct: number | null; maxLeverage: number; mmr: number };
type FlashDecision = { at: number; market: string; action: string; amount: number; deposited: number; reasons: string[]; health: number };
type TopUp = { id: number; amount: number; status: string; started_at: number; steps: { label: string; detail?: string; txs?: { label: string; url: string; hash: string }[] }[] };
type FlashResp = {
  account: { wallet: string; ledger: { address: string; exists: boolean; location: string | null; usdc: number }; basket: { address: string; exists: boolean; location: string | null }; walletUsdc: number; positions: FlashPosition[]; readAt: number };
  guard: { enabled: boolean; maxTopUp: number; dailyCap: number; spent24h: number };
  decisions: FlashDecision[];
  topUps: TopUp[];
  keeper: { lastCycle: number; guarded: number };
};

const solTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const solAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
const linkCls = "underline decoration-ink/25 underline-offset-[3px] hover:text-ink";

export default function FlashPage() {
  const { publicKey } = useWallet();
  const mine = publicKey?.toBase58() ?? null;
  const [input, setInput] = useState(DEMO_FLASH_OWNER);
  const [wallet, setWallet] = useState(DEMO_FLASH_OWNER);
  useEffect(() => {
    if (!mine) return;
    setInput(mine);
    setWallet(mine);
  }, [mine]);
  const q = useQuery({ queryKey: ["flash", wallet], queryFn: () => api<FlashResp>(`/api/flash/${wallet}`), refetchInterval: 20_000 });
  const a = q.data?.account;
  const isMine = !!mine && wallet === mine;
  return (
    <>
      <PageHead
        title="Flash watch"
        sub="Flash Trade is a Solana perp DEX. This page reads its devnet deployment (pool devnet.1): positions, margin and your Flash deposit ledger, read by Kedge's server and priced by CoinGecko. The keeper can fund your ledger within your caps. Moving that USDC into a position takes one tap from you."
      />
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <a href="https://docs.flash.trade" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-[13px] font-medium text-ink no-underline">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-ink text-on-ink"><Icon name="bolt" size={14} weight="fill" /></span>
          Flash Trade
        </a>
        <Pill tone="sky">Solana devnet</Pill>
        <a href={solAddr(FLASH_DEVNET_PROGRAM)} target="_blank" rel="noopener noreferrer" className={`font-mono text-[12.5px] text-muted ${linkCls}`}>FTPP4j…ER4</a>
        <CoinGeckoMark />
      </div>
      <form
        className="panel flex flex-col gap-2 rounded-[20px] p-3 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) setWallet(input.trim());
        }}
      >
        <input className={`${inputCls} font-mono text-[13px]`} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Solana wallet (Flash trader)" spellCheck={false} aria-label="Wallet" />
        <Button type="submit" variant="primary" icon="eye">Watch</Button>
      </form>
      <p className="mt-2 px-1 text-[12px] text-muted">
        {isMine ? "Showing your connected wallet." : wallet === DEMO_FLASH_OWNER ? "The default is Kedge's demo wallet, whose ledger the keeper funded on devnet." : "Showing a pasted wallet (read-only)."}
        {mine && !isMine && <> <button type="button" className={linkCls} onClick={() => { setInput(mine); setWallet(mine); }}>Use my wallet</button></>}
      </p>
      {q.error && <StatusNote tone="err" className="mt-4">{(q.error as Error).message}</StatusNote>}
      {q.isLoading && <div className="panel mt-5 h-60 animate-pulse rounded-[24px]" />}
      {q.data && a && (
        <div className="mt-5 space-y-5">
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
            <Stat label="Flash ledger" value={usd(a.ledger.usdc)} sub={a.ledger.exists ? "USDC, not in a position" : "no ledger yet"} />
            <Stat label="Wallet USDC" value={usd(a.walletUsdc)} sub="Flash devnet USDC" />
            <Stat label="Open positions" value={String(a.positions.length)} sub={a.basket.exists ? `basket on ${a.basket.location === "rollup" ? "the rollup" : "base layer"}` : "no basket yet"} />
            <Stat label="Keeper on Flash" value={q.data.guard.enabled ? "On" : "Off"} tone={q.data.guard.enabled ? "up" : undefined} sub={`${usd(q.data.guard.maxTopUp, 0)} per top-up, ${usd(q.data.guard.dailyCap, 0)} a day`} />
          </div>
          <Positions data={q.data} isMine={isMine} />
          <KeeperCard data={q.data} isMine={isMine} />
        </div>
      )}
    </>
  );
}

function Positions({ data, isMine }: { data: FlashResp; isMine: boolean }) {
  const a = data.account;
  return (
    <SectionCard title="Positions" icon="position" actions={<Addr value={a.wallet} href={solAddr(a.wallet)} />}>
      {a.positions.length === 0 ? (
        <Empty title="No open Flash positions" text="Flash's devnet program currently refuses new positions for everyone (InstructionNotAllowed), so most wallets show none. The ledger above is live." />
      ) : (
        <div className="space-y-2.5">
          {a.positions.map((p) => {
            const d = data.decisions.find((x) => x.market === p.market);
            return (
              <div key={p.market} className="rounded-2xl bg-well p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[15px]">{p.name} <Pill tone={p.side === "long" ? "up" : "down"}>{p.side}</Pill></div>
                  {d && <Pill tone={d.action === "top_up" ? "warn" : d.action === "waiting_on_you" ? "sky" : "neutral"}>{d.action.replaceAll("_", " ")}</Pill>}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px] sm:grid-cols-3 lg:grid-cols-6">
                  <Cell k="Size" v={usd(p.sizeUsd)} />
                  <Cell k="Entry" v={price(p.entry)} />
                  <Cell k="CoinGecko" v={p.price === null ? "—" : price(p.price)} />
                  <Cell k="Collateral" v={usd(p.collateralUsd)} />
                  <Cell k="Liquidation" v={price(p.liquidationPrice)} tone="down" />
                  <Cell k="Distance" v={p.distancePct !== null && p.distancePct > 1000 ? "> 1,000%" : pct(p.distancePct)} />
                </div>
                {p.health !== null && (
                  <div className="mt-3 flex items-center gap-3">
                    <span className="w-24 shrink-0 text-[12.5px] text-muted">Health {p.health.toFixed(1)}</span>
                    <HealthBar health={p.health} trigger={30} warn={50} />
                  </div>
                )}
                {d && d.reasons.length > 0 && <p className="mt-2 text-[12.5px] leading-[18px] text-ink/70">{d.reasons.join(" ")}</p>}
                {isMine && a.ledger.usdc > 0 && <AddToPosition market={p.market} max={a.ledger.usdc} wallet={a.wallet} />}
              </div>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-[12px] leading-[17px] text-muted">Maintenance is size ÷ the custody&apos;s max leverage plus the close fee, the same rule Flash&apos;s SDK uses for liquidation. Health is Kedge&apos;s estimate from CoinGecko prices. Read {ago(a.readAt)}.</p>
    </SectionCard>
  );
}

function Cell({ k, v, tone }: { k: string; v: string; tone?: "down" }) {
  return (
    <div className="min-w-0">
      <div className="text-[12px] text-muted">{k}</div>
      <div className={`truncate tabular-nums ${tone === "down" ? "text-down" : ""}`}>{v}</div>
    </div>
  );
}

function AddToPosition({ market, max, wallet }: { market: string; max: number; wallet: string }) {
  const { signAndSend } = useKedgeWallet();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string; url?: string } | null>(null);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Button
        variant="primary"
        size="sm"
        icon="plus"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            const r = await signAndSend("flash-add", () => api<{ tx: string }>("/api/tx/flash-add", { body: { wallet, market, amount: max } }));
            setMsg({ tone: "ok", text: "Added to your position.", url: r.url });
            await qc.invalidateQueries({ queryKey: ["flash"] });
          } catch (e) {
            setMsg({ tone: "err", text: (e as Error).message });
          } finally {
            setBusy(false);
          }
        }}
      >
        Add {usd(max)} to position
      </Button>
      {msg && <span className={`text-[12.5px] ${msg.tone === "ok" ? "text-up" : "text-down"}`}>{msg.text} {msg.url && <a href={msg.url} target="_blank" rel="noopener noreferrer" className={linkCls}>View tx</a>}</span>}
    </div>
  );
}

function KeeperCard({ data, isMine }: { data: FlashResp; isMine: boolean }) {
  const { signAction } = useKedgeWallet();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const on = data.guard.enabled;
  return (
    <SectionCard title="Keeper on Flash" icon="shield" actions={<Pill tone={on ? "up" : "neutral"}>{on ? "On" : "Off"}</Pill>}>
      <ol className="grid gap-2.5 md:grid-cols-3">
        {[
          { t: "Keeper funds your ledger", b: "When decide() says top up, the keeper calls deposit_direct: it signs and pays from its devnet USDC, and your Flash deposit ledger is credited. You sign nothing. Same caps as your Guard." },
          { t: "You tap Add to position", b: "add_collateral_er moves ledger USDC into a position. Flash only accepts your signature or a session key for it, so Kedge builds it and your wallet signs." },
          { t: "Why no session key", b: "A Flash session key is scoped to the whole program, not one instruction. It could also close positions or remove collateral, so Kedge doesn't ask for one." },
        ].map((s, i) => (
          <li key={s.t} className="flex min-w-0 gap-3 rounded-2xl bg-well px-4 py-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-[12px] text-on-ink tabular-nums">{i + 1}</span>
            <div className="min-w-0">
              <div className="text-[14px] tracking-[-0.015em]">{s.t}</div>
              <div className="mt-0.5 text-[12.5px] leading-[18px] text-ink/70">{s.b}</div>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {isMine ? (
          <Button
            variant={on ? "secondary" : "primary"}
            icon="shield"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                await signAction("flash-guard", { enabled: !on }, "/api/flash/guard");
                await qc.invalidateQueries({ queryKey: ["flash"] });
              } catch (e) {
                setErr((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {on ? "Turn off" : "Turn on for my wallet"}
          </Button>
        ) : (
          <span className="text-[13px] text-muted">Connect this wallet to turn the keeper on or off.</span>
        )}
        <Button href="/app/guard" variant="ghost" size="sm" iconRight="arrow-right">Caps in Guard</Button>
        {err && <span className="text-[12.5px] text-down">{err}</span>}
      </div>
      <div className="mt-4 space-y-2">
        <div className="text-[13px] text-muted">Recent keeper fundings</div>
        {data.topUps.length === 0 ? (
          <p className="text-[13px] text-ink/70">
            None for this wallet yet. Kedge&apos;s first real one, for the demo wallet: <a href={solTx(PROOFS.flashDepositDirect)} target="_blank" rel="noopener noreferrer" className={`font-mono ${linkCls}`}>4bGf2t…ahT4Y</a> (5 USDC, deposit_direct, the owner didn&apos;t sign).
          </p>
        ) : (
          data.topUps.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-well px-4 py-2.5 text-[13px]">
              <span className="tabular-nums">{usd(t.amount)} · {t.status}</span>
              <span className="text-muted">{ago(t.started_at)}</span>
              {t.steps[0]?.txs?.[0] && <a href={t.steps[0].txs[0].url} target="_blank" rel="noopener noreferrer" className={`font-mono ${linkCls}`}>{t.steps[0].txs[0].hash.slice(0, 6)}…</a>}
            </div>
          ))
        )}
      </div>
      <p className="mt-4 text-[12px] leading-[17px] text-muted">
        <Icon name="info" size={14} className="mr-1 inline" />Devnet only. The keeper&apos;s USDC is Flash devnet USDC minted from the public SPL token faucet. The keeper checks Flash every 60 s{data.keeper.lastCycle ? `, last ${ago(data.keeper.lastCycle)}` : ""}. Flash currently gates opening positions on devnet, so the add step can&apos;t run end to end there today.
      </p>
    </SectionCard>
  );
}
