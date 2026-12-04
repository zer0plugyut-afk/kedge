import "server-only";
import { marketById, type MarketId } from "@/lib/markets";
import { config } from "./config";
import { dailyCapFromReasons, dailyCapResumesAt } from "@/lib/block-reason";
import { decide, type Assessment, type Decision, type Position } from "@/lib/risk/engine";
import { funding, marketSignals, type MarketSignals } from "./signals";
import { store, type PositionRow } from "./store";
import { busy, runTopUp, treasury, walletPullAvailable } from "./topup";
import { solanaAllowance } from "./solana";
import { PublicKey } from "@solana/web3.js";
import { readAccounts, type VelocityAccount } from "./velocity";
import { shared } from "./global";

/**
 * The keeper loop. Every cycle: one CoinGecko read per market (shared cache), one Velocity batch read for all guarded
 * accounts, then a decision per open position. Decisions are logged when the action changes (and every 30 minutes as
 * a heartbeat) with every input, so each one can be re-derived.
 */
const CYCLE_MS = 15_000;
const HEARTBEAT_MS = 30 * 60_000;

export type LiveView = { positionId: number; at: number; price: number; shadowPct: number; decision: Decision; inputs: DecisionInputs };
export type DecisionInputs = {
  market: MarketId;
  price: number;
  coingeckoPrice: number;
  sigma: number | null;
  vol1hPct: number | null;
  liquidityGrade: string | null;
  liquidityMultiplier: number | null;
  tradeFlowNetUsd: number | null;
  dexGapPct: number | null;
  dexGapCrossPct: number | null;
  fundingPerDay: number | null;
  mmr: number;
  marginSource: string;
  margin: number;
  size: number;
  entry: number;
  side: "long" | "short";
  collateralOnChain: number | null;
  delegateOk: boolean;
};

const state = shared("keeper", () => ({
  started: 0,
  lastCycle: 0,
  lastError: null as string | null,
  cycles: 0,
  live: new Map<number, LiveView>(),
  accounts: new Map<string, VelocityAccount>(),
  reserve: null as number | null,
  reserves: {} as Record<string, number | null>,
  running: false,
}));

export const keeperState = () => ({ started: state.started, lastCycle: state.lastCycle, cycles: state.cycles, lastError: state.lastError, cycleMs: CYCLE_MS, topUpInFlight: busy.now });
export const liveView = (positionId: number) => state.live.get(positionId);
export const cachedAccount = (wallet: string) => state.accounts.get(wallet);

export function inputsFor(p: PositionRow, s: MarketSignals, price: number, acct: VelocityAccount | undefined): DecisionInputs {
  return {
    market: p.market as MarketId,
    price,
    coingeckoPrice: s.price,
    sigma: s.sigma,
    vol1hPct: s.vol1hPct,
    liquidityGrade: s.liquidity?.grade ?? null,
    liquidityMultiplier: s.liquidity?.multiplier ?? null,
    tradeFlowNetUsd: s.tradeFlow?.netUsd ?? null,
    dexGapPct: s.dexGapPct,
    dexGapCrossPct: s.dexGapCrossPct,
    fundingPerDay: funding(p.side, p.size * price, s),
    mmr: s.mmr,
    marginSource: s.marginSource,
    margin: p.margin,
    size: p.size,
    entry: p.entry,
    side: p.side,
    collateralOnChain: acct?.exists ? acct.collateral : null,
    delegateOk: !!acct?.exists && acct.delegate === config.keeper().publicKey.toBase58(),
  };
}

export const toPosition = (p: PositionRow, mmr: number): Position => ({ side: p.side, size: p.size, entry: p.entry, collateral: p.margin, mmr });

export function summarize(a: Assessment) {
  return { health: a.health, liquidationPrice: a.liquidationPrice, triggerPrice: a.triggerPrice, liqProbability: a.liqProbability, distancePct: a.distancePct, equity: a.equity, maintenance: a.maintenance };
}

async function cycle() {
  const positions = store.openPositions(undefined, "live");
  state.lastCycle = Date.now();
  state.cycles++;
  if (!positions.length) return;
  const ids = [...new Set(positions.map((p) => p.market as MarketId))].filter((id) => marketById(id));
  const [signals, accounts, t] = await Promise.all([marketSignals(ids), readAccounts([...new Set(positions.map((p) => p.wallet))]), state.cycles % 4 === 1 || state.reserve === null ? treasury() : null]);
  if (t) {
    state.reserve = t.reserveUsdc;
    state.reserves = Object.fromEntries((t.sources ?? []).map((x) => [x.id, x.usdc]));
  }
  for (const [k, v] of accounts) state.accounts.set(k, v);

  for (const p of positions) {
    const s = signals[p.market];
    if (!s || !Number.isFinite(s.price)) continue;
    const guard = store.guard(p.wallet);
    const price = s.price * (1 + guard.shadowPct / 100);
    const acct = accounts.get(p.wallet);
    const inputs = inputsFor(p, s, price, acct);
    const spent = store.spent24h(p.wallet);
    const sourceReserve = state.reserves[guard.sourceChain] ?? (guard.sourceChain === "near-testnet" ? state.reserve ?? 0 : 0) ?? 0;
    const walletAvail = await walletPullAvailable(p.wallet);
    const solAvail = guard.fundingSource === "solana" ? await solanaAllowance(new PublicKey(p.wallet), config.keeper().publicKey).then((a) => Math.min(a.allowance, a.balance)) : 0;
    const reserve =
      guard.fundingSource === "solana"
        ? solAvail
        : guard.fundingSource === "wallet"
        ? (guard.fallbackToReserve ? Math.max(walletAvail, sourceReserve ?? 0) : walletAvail)
        : (sourceReserve ?? 0);
    let d = decide(toPosition(p, s.mmr), { price, sigma: s.sigma, liquidity: s.liquidity, fundingPerDay: inputs.fundingPerDay }, guard, {
      spent24h: spent.spent,
      lastTopUpAt: spent.last,
      now: Date.now(),
      reserve,
      inFlight: spent.running || busy.now,
    });
    if (d.action === "top_up" && !inputs.delegateOk) d = { ...d, action: "blocked", amount: 0, reasons: [...d.reasons, acct?.exists ? "Kedge isn't this account's delegate, so it can't deposit. Set the delegate in Guard." : "This wallet has no Velocity account yet."] };
    state.live.set(p.id, { positionId: p.id, at: Date.now(), price, shadowPct: guard.shadowPct, decision: d, inputs });

    if (d.assessment.health <= 0) {
      store.closePosition(p.id, price, "liquidated");
      store.log({ wallet: p.wallet, position_id: p.id, kind: "position", action: "liquidated", title: `${p.market} ${p.side} liquidated at ${price}`, data: { inputs, assessment: summarize(d.assessment) } });
      state.live.delete(p.id);
      continue;
    }

    const waiting = d.action === "blocked" && (spent.running || busy.now);
    const last = store.lastEvent(p.id, "decision");
    if (!waiting && (!last || last.action !== d.action || Date.now() - last.at > HEARTBEAT_MS)) {
      const cap = d.action === "blocked" ? dailyCapFromReasons(d.reasons) : null;
      const freesAt = cap ? dailyCapResumesAt(cap.cap, spent.window) : null;
      store.log({ wallet: p.wallet, position_id: p.id, kind: "decision", action: d.action, title: title(p, d), data: { reasons: d.reasons, amount: d.amount, inputs, assessment: summarize(d.assessment), shadowPct: guard.shadowPct, ...(freesAt ? { freesAt } : {}) } });
    }
    if (d.action === "top_up") void topUp(p, d);
  }
}

const title = (p: PositionRow, d: Decision) =>
  d.action === "top_up" ? `Top up ${d.amount.toFixed(2)} dUSDT on ${p.market}` : d.action === "blocked" ? `Top-up blocked on ${p.market}` : d.action === "warn" ? `${p.market} health ${d.assessment.health.toFixed(0)}: watching closely` : `${p.market} health ${d.assessment.health.toFixed(0)}: holding`;

export async function topUp(p: PositionRow, d: Decision) {
  const r = await runTopUp(p.wallet, p.id, d.amount);
  store.log({
    wallet: p.wallet,
    position_id: p.id,
    kind: "topup",
    action: r.ok ? "done" : "failed",
    title: r.ok
      ? r.payer === "solana"
        ? `Topped up ${r.deposited.toFixed(2)} dUSDT on ${p.market} from your Solana wallet`
        : r.payer === "wallet"
        ? `Topped up ${r.deposited.toFixed(2)} dUSDT on ${p.market} from your ${r.sourceChain} wallet`
        : r.payer === "reserve-fallback"
          ? `Topped up ${r.deposited.toFixed(2)} dUSDT on ${p.market} from the ${r.sourceChain} shared testnet reserve (demo/testnet fallback)`
          : `Topped up ${r.deposited.toFixed(2)} dUSDT on ${p.market} from the ${r.sourceChain} shared testnet reserve`
      : `Top-up on ${p.market} failed`,
    // Confidential receipts are public too, so they leave out the EVM address.
    data: { topUpId: r.id, requested: d.amount, deposited: r.deposited, sourceChain: r.sourceChain, payer: r.payer, confidential: r.confidential, evmAddress: r.confidential ? null : store.guard(p.wallet).evmAddress, steps: r.steps },
  });
  return r;
}

export function startKeeper() {
  if (state.running || !config.keeperEnabled) return;
  state.running = true;
  state.started = Date.now();
  store.failStaleTopUps();
  const loop = async () => {
    try {
      await cycle();
      state.lastError = null;
    } catch (e) {
      state.lastError = (e as Error).message.slice(0, 200);
    }
    setTimeout(loop, CYCLE_MS);
  };
  setTimeout(loop, 3000);
}
