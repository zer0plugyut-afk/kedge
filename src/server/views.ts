import "server-only";
import { maskEvm } from "./privacy";
import { PublicKey } from "@solana/web3.js";
import type { MarketId } from "@/lib/markets";
import { config } from "./config";
import { inputsFor, liveView, summarize, toPosition } from "./keeper";
import { decide } from "@/lib/risk/engine";
import { marketSignals } from "./signals";
import { balances } from "./solana";
import { store, type PositionRow } from "./store";
import { readAccounts } from "./velocity";

/** The account page's data, assembled on the server from the keeper's cache plus one fresh Velocity read. */
export async function accountView(wallet: string) {
  const owner = new PublicKey(wallet);
  const [accts, bal] = await Promise.all([readAccounts([wallet]), balances(owner).catch(() => ({ sol: 0, dusdt: 0 }))]);
  const acct = accts.get(wallet)!;
  const guard = store.guard(wallet);
  const rows = store.positions(wallet, 30);
  const open = rows.filter((r) => r.closed_at === null);
  const signals = open.length ? await marketSignals([...new Set(open.map((p) => p.market as MarketId))]) : {};
  const spent = store.spent24h(wallet);
  const positions = rows.map((p) => {
    if (p.closed_at !== null) return { ...p, live: null };
    const cached = liveView(p.id);
    if (cached && Date.now() - cached.at < 60_000) return { ...p, live: { ...cached, assessment: summarize(cached.decision.assessment) } };
    const s = signals[p.market];
    if (!s) return { ...p, live: null };
    const price = s.price * (1 + guard.shadowPct / 100);
    const d = decide(toPosition(p, s.mmr), { price, sigma: s.sigma, liquidity: s.liquidity, fundingPerDay: null }, guard, { spent24h: spent.spent, lastTopUpAt: spent.last, now: Date.now(), reserve: Infinity, inFlight: spent.running });
    return { ...p, live: { positionId: p.id, at: Date.now(), price, shadowPct: guard.shadowPct, decision: d, inputs: inputsFor(p, s, price, acct), assessment: summarize(d.assessment) } };
  });
  const allocated = store.allocatedMargin(wallet);
  return {
    wallet,
    keeper: config.keeper().publicKey.toBase58(),
    isDemo: wallet === config.demo().publicKey.toBase58(),
    velocity: acct,
    delegateOk: acct.exists && acct.delegate === config.keeper().publicKey.toBase58(),
    balances: bal,
    guard: { ...guard, evmAddress: maskEvm(guard.evmAddress) },
    positions,
    allocated,
    free: Math.max(0, acct.collateral - allocated),
    spent24h: spent.spent,
    topUps: store.topUps(wallet, 10),
  };
}

export type AccountView = Awaited<ReturnType<typeof accountView>>;
export type PositionView = AccountView["positions"][number] & PositionRow;
