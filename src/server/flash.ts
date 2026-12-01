import "server-only";
import { ComputeBudgetProgram, Connection, PublicKey, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { decide, liquidationPrice, type Decision, health as healthAt, equity as equityAt, maintenance as maintenanceAt } from "@/lib/risk/engine";
import { marketById, type MarketId } from "@/lib/markets";
import { prices } from "./coingecko";
import { config } from "./config";
import {
  addCollateralErIx, basketPda, flashDeposit, decodeBasket, decodeCustodyRisk, decodeLedger, depositDirectIx, faucetUsdcIx, FLASH_COINGECKO, FLASH_ER_RPC,
  FLASH_PROGRAM, FLASH_USDC, flashMarket, initLedgerIx, ledgerPda, ledgerUsdc, toEnginePosition, usdcAta, usdcBase, type FlashBasket, type FlashLedger, type FlashRisk,
} from "./flash-core";
import { shared } from "./global";
import { marketSignals } from "./signals";
import { connection, solTxUrl } from "./solana";
import { store, type Step } from "./store";

/**
 * Flash Trade on Solana devnet (pool devnet.1). Reads go through this server only (base layer plus Flash's MagicBlock
 * ephemeral rollup), cached, so the browser never calls an RPC. The keeper's only Flash write is deposit_direct, which
 * credits the trader's deposit ledger; moving that into a position (add_collateral_er) needs the owner's signature.
 */
const DELEGATION_PROGRAM = new PublicKey("DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh");
const ACCOUNT_TTL = 15_000;
const RISK_TTL = 10 * 60_000;
/** Keeper top-ups come from its own devnet USDC, minted from the public faucet when it runs low. */
const KEEPER_MIN_USDC = 50;
const FAUCET_MINT_USDC = 100;

const er = () => (cache.er ??= new Connection(FLASH_ER_RPC, "confirmed"));
const cache = shared("flash", () => ({
  er: null as Connection | null,
  accounts: new Map<string, { at: number; value: Promise<FlashView> }>(),
  risk: new Map<string, { at: number; value: FlashRisk }>(),
  live: new Map<string, FlashDecisionView>(),
  lastLogged: new Map<string, { action: string; at: number }>(),
  busy: new Set<string>(),
  lastCycle: 0,
}));

export type FlashPositionView = {
  market: string;
  name: string;
  symbol: string;
  side: "long" | "short";
  sizeUsd: number;
  size: number;
  entry: number;
  collateralUsd: number;
  price: number | null;
  coingeckoId: string | null;
  equity: number | null;
  maintenance: number | null;
  health: number | null;
  liquidationPrice: number | null;
  distancePct: number | null;
  maxLeverage: number;
  mmr: number;
};
export type FlashDecisionView = { at: number; market: string; action: Decision["action"] | "waiting_on_you"; amount: number; deposited: number; reasons: string[]; health: number };
export type FlashView = {
  wallet: string;
  cluster: "devnet";
  pool: "devnet.1";
  program: string;
  ledger: { address: string; exists: boolean; location: "base" | "rollup" | null; usdc: number; deposits: { mint: string; amount: number }[] };
  basket: { address: string; exists: boolean; location: "base" | "rollup" | null };
  walletUsdc: number;
  positions: FlashPositionView[];
  readAt: number;
};

async function readFrom(addr: PublicKey): Promise<{ data: Buffer; location: "base" | "rollup" } | null> {
  const base = await connection().getAccountInfo(addr);
  if (base && base.owner.equals(FLASH_PROGRAM)) return { data: base.data, location: "base" };
  // Delegated to the rollup (or only ever created there): the live copy is on the ER.
  const r = await er().getAccountInfo(addr).catch(() => null);
  if (r && r.owner.equals(FLASH_PROGRAM)) return { data: r.data, location: "rollup" };
  if (base && base.owner.equals(DELEGATION_PROGRAM)) return null;
  return null;
}

async function custodyRisk(custody: PublicKey): Promise<FlashRisk> {
  const k = custody.toBase58();
  const hit = cache.risk.get(k);
  if (hit && Date.now() - hit.at < RISK_TTL) return hit.value;
  const a = (await er().getAccountInfo(custody).catch(() => null)) ?? (await connection().getAccountInfo(custody));
  if (!a) throw new Error(`Flash custody ${k} not found`);
  const value = decodeCustodyRisk(a.data);
  cache.risk.set(k, { at: Date.now(), value });
  return value;
}

/** CoinGecko price for a Flash target symbol: the shared signal cache for markets Kedge already reads, else /simple/price. */
async function cgPrice(symbol: string): Promise<{ id: string | null; price: number | null }> {
  const id = FLASH_COINGECKO[symbol] ?? null;
  if (!id) return { id, price: null };
  if (marketById(symbol)) {
    const s = (await marketSignals([symbol as MarketId]).catch(() => ({}) as Record<string, { price: number }>))[symbol];
    if (s && Number.isFinite(s.price)) return { id, price: s.price };
  }
  const p = await prices([id]).catch(() => ({}) as Record<string, { usd: number }>);
  return { id, price: p[id]?.usd ?? null };
}

async function load(wallet: string): Promise<FlashView> {
  const owner = new PublicKey(wallet);
  const [ledgerAcct, basketAcct, bal] = await Promise.all([
    readFrom(ledgerPda(owner)),
    readFrom(basketPda(owner)),
    connection().getTokenAccountBalance(usdcAta(owner)).catch(() => null),
  ]);
  const ledger: FlashLedger | null = ledgerAcct ? decodeLedger(ledgerAcct.data) : null;
  const basket: FlashBasket | null = basketAcct ? decodeBasket(basketAcct.data) : null;
  const positions: FlashPositionView[] = [];
  for (const p of basket?.positions ?? []) {
    if (!p.active) continue;
    const m = flashMarket(p.market);
    if (!m) continue;
    const risk = await custodyRisk(m.target.custody);
    const ep = toEnginePosition(p, m.side, risk);
    const { id, price } = await cgPrice(m.target.symbol);
    const liq = liquidationPrice(ep);
    positions.push({
      market: p.market,
      name: m.name,
      symbol: m.target.symbol,
      side: m.side,
      sizeUsd: p.sizeUsd,
      size: ep.size,
      entry: ep.entry,
      collateralUsd: ep.collateral,
      price,
      coingeckoId: id,
      equity: price === null ? null : equityAt(ep, price),
      maintenance: price === null ? null : maintenanceAt(ep, price),
      health: price === null ? null : healthAt(ep, price),
      liquidationPrice: liq,
      distancePct: price && liq ? (Math.abs(price - liq) / price) * 100 : null,
      maxLeverage: risk.maxLeverage,
      mmr: ep.mmr,
    });
  }
  return {
    wallet,
    cluster: "devnet",
    pool: "devnet.1",
    program: FLASH_PROGRAM.toBase58(),
    ledger: { address: ledgerPda(owner).toBase58(), exists: !!ledger, location: ledgerAcct?.location ?? null, usdc: ledgerUsdc(ledger), deposits: (ledger?.deposits ?? []).map((d) => ({ mint: d.mint, amount: d.mint === FLASH_USDC.toBase58() ? d.amount / 1e6 : d.amount })) },
    basket: { address: basketPda(owner).toBase58(), exists: !!basket, location: basketAcct?.location ?? null },
    walletUsdc: Number(bal?.value.uiAmount ?? 0),
    positions,
    readAt: Date.now(),
  };
}

/** Cached Flash view of one wallet (15 s). */
export function flashAccount(wallet: string, fresh = false): Promise<FlashView> {
  const hit = cache.accounts.get(wallet);
  if (!fresh && hit && Date.now() - hit.at < ACCOUNT_TTL) return hit.value;
  const value = load(wallet);
  cache.accounts.set(wallet, { at: Date.now(), value });
  value.catch(() => cache.accounts.delete(wallet));
  if (cache.accounts.size > 500) for (const [k, e] of cache.accounts) if (Date.now() - e.at > ACCOUNT_TTL) cache.accounts.delete(k);
  return value;
}

export const flashDecisions = (wallet: string) => [...cache.live.values()].filter((d) => d.market.startsWith(`${wallet}:`)).map((d) => ({ ...d, market: d.market.split(":")[1] }));

async function keeperUsdc(): Promise<number> {
  const b = await connection().getTokenAccountBalance(usdcAta(config.keeper().publicKey)).catch(() => null);
  return Number(b?.value.uiAmount ?? 0);
}

async function sendBase(ixs: TransactionInstruction[]): Promise<string> {
  const keeper = config.keeper();
  const c = connection();
  const bh = await c.getLatestBlockhash("confirmed");
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: keeper.publicKey, recentBlockhash: bh.blockhash, instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }), ...ixs] }).compileToV0Message());
  tx.sign([keeper]);
  const sig = await c.sendRawTransaction(tx.serialize(), { maxRetries: 3 });
  const res = await c.confirmTransaction({ signature: sig, blockhash: bh.blockhash, lastValidBlockHeight: bh.lastValidBlockHeight }, "confirmed");
  if (res.value.err) throw new Error(`Transaction ${sig} failed: ${JSON.stringify(res.value.err)}`);
  return sig;
}

/**
 * Keeper top-up on Flash: deposit_direct from the keeper's devnet USDC into the owner's deposit ledger. Mints from the
 * public devnet USDC faucet first if the keeper is low, and creates the ledger if missing (the keeper pays; the owner
 * signs nothing). Recorded as a top-up so it counts against the same rolling 24 h cap.
 */
export async function flashTopUp(wallet: string, amount: number, market: string | null): Promise<{ ok: boolean; sig?: string; error?: string }> {
  const owner = new PublicKey(wallet);
  const keeper = config.keeper().publicKey;
  const steps: Step[] = [{ label: `Fund your Flash deposit ledger with ${amount.toFixed(2)} USDC (deposit_direct)`, state: "now" }];
  const id = store.startTopUp(wallet, null, amount, steps);
  cache.busy.add(wallet);
  try {
    const ixs: TransactionInstruction[] = [];
    if ((await keeperUsdc()) < Math.max(amount, KEEPER_MIN_USDC)) ixs.push(faucetUsdcIx(keeper, keeper, usdcBase(FAUCET_MINT_USDC)));
    if (!(await readFrom(ledgerPda(owner)))) ixs.push(initLedgerIx(owner, keeper));
    ixs.push(depositDirectIx(keeper, owner, usdcBase(amount)));
    const sig = await sendBase(ixs);
    steps[0] = { ...steps[0], state: "done", detail: "Credited to your Flash ledger. Tap Add to position on the Flash page to move it into the position.", txs: [{ label: "deposit_direct", url: solTxUrl(sig), hash: sig }] };
    store.updateTopUp(id, steps, "done");
    store.log({ wallet, position_id: null, kind: "topup", action: "done", title: `Funded your Flash ledger with ${amount.toFixed(2)} USDC`, data: { venue: "flash", market, amount, tx: sig, steps } });
    cache.accounts.delete(wallet);
    return { ok: true, sig };
  } catch (e) {
    const error = (e as Error).message.slice(0, 300);
    steps[0] = { ...steps[0], state: "fail", detail: error };
    store.updateTopUp(id, steps, "failed");
    store.log({ wallet, position_id: null, kind: "topup", action: "failed", title: "Flash top-up failed", data: { venue: "flash", market, amount, error } });
    return { ok: false, error };
  } finally {
    cache.busy.delete(wallet);
  }
}

/**
 * One keeper pass over Flash-guarded wallets. Same decide() and the same guard caps as Velocity. USDC already waiting in
 * the ledger counts toward the amount, so the keeper doesn't keep depositing while it waits for the owner's tap.
 */
export async function flashCycle(): Promise<void> {
  cache.lastCycle = Date.now();
  for (const wallet of store.flashGuarded()) {
    let view: FlashView;
    try {
      view = await flashAccount(wallet, true);
    } catch {
      continue;
    }
    const guard = store.guard(wallet);
    let waiting = view.ledger.usdc;
    for (const p of view.positions) {
      if (p.price === null) continue;
      const key = `${wallet}:${p.market}`;
      const m = flashMarket(p.market)!;
      const risk = await custodyRisk(m.target.custody);
      const ep = { side: p.side, size: p.size, entry: p.entry, collateral: p.collateralUsd, mmr: 1 / risk.maxLeverage + risk.closeFeeRate };
      const spent = store.spent24h(wallet);
      const reserve = await keeperUsdc().then((u) => u + FAUCET_MINT_USDC);
      const sig = marketById(p.symbol) ? (await marketSignals([p.symbol as MarketId]).catch(() => ({}) as Record<string, never>))[p.symbol] : undefined;
      const d = decide(ep, { price: p.price, sigma: sig?.sigma ?? null, liquidity: sig?.liquidity ?? null, fundingPerDay: null }, guard, { spent24h: spent.spent, lastTopUpAt: spent.last, now: Date.now(), reserve, inFlight: spent.running || cache.busy.has(wallet) });
      let action: FlashDecisionView["action"] = d.action;
      let amount = 0;
      const reasons = [...d.reasons];
      if (d.action === "top_up") {
        const r = flashDeposit(d.amount, waiting, { maxTopUp: guard.maxTopUp, dailyCap: guard.dailyCap, spent24h: spent.spent });
        const need = r.need;
        amount = r.amount;
        if (need === 0) {
          action = "waiting_on_you";
          reasons.push(`${waiting.toFixed(2)} USDC is already in your Flash ledger. Tap Add to position to use it.`);
        } else if (amount === 0) {
          action = "blocked";
          reasons.push("Your daily cap is used up.");
        }
      }
      cache.live.set(key, { at: Date.now(), market: key, action, amount, deposited: waiting, reasons, health: d.assessment.health });
      const last = cache.lastLogged.get(key);
      if (!last || last.action !== action || Date.now() - last.at > 30 * 60_000) {
        cache.lastLogged.set(key, { action, at: Date.now() });
        store.log({ wallet, position_id: null, kind: "decision", action, title: `Flash ${p.name} health ${d.assessment.health.toFixed(0)}: ${action === "top_up" ? `fund ledger ${amount.toFixed(2)} USDC` : action.replaceAll("_", " ")}`, data: { venue: "flash", market: p.market, reasons, amount, price: p.price, health: d.assessment.health } });
      }
      if (action === "top_up" && amount > 0 && !cache.busy.has(wallet)) {
        const r = await flashTopUp(wallet, amount, p.market);
        if (r.ok) waiting += amount;
      }
    }
  }
}

export const flashKeeperState = () => ({ lastCycle: cache.lastCycle, guarded: store.flashGuarded().length });

/** Unsigned add_collateral_er for the owner to sign, with a rollup blockhash. Kedge relays it to the rollup. */
export async function buildAddCollateralTx(wallet: string, market: string, amount: number): Promise<VersionedTransaction> {
  const owner = new PublicKey(wallet);
  const m = flashMarket(market);
  if (!m) throw new Error("Unknown Flash market");
  const { blockhash } = await er().getLatestBlockhash("confirmed");
  const msg = new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), addCollateralErIx(owner, m, usdcBase(amount))] }).compileToV0Message();
  return new VersionedTransaction(msg);
}

/** Relay a wallet-signed add_collateral_er to the rollup, after checking it is exactly that and nothing else. */
export async function relayAddCollateral(wallet: string, tx: VersionedTransaction): Promise<string> {
  const owner = new PublicKey(wallet);
  const keys = tx.message.staticAccountKeys;
  if (!keys[0]?.equals(owner)) throw new Error("The fee payer must be your wallet");
  const progs = tx.message.compiledInstructions.map((ix) => keys[ix.programIdIndex].toBase58());
  const allowed = new Set([FLASH_PROGRAM.toBase58(), ComputeBudgetProgram.programId.toBase58()]);
  if (progs.some((p) => !allowed.has(p))) throw new Error("Only add_collateral_er can be relayed to the Flash rollup");
  const sig = await er().sendRawTransaction(tx.serialize(), { skipPreflight: false });
  await er().confirmTransaction(sig, "confirmed");
  cache.accounts.delete(wallet);
  return sig;
}
export const erTxUrl = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=custom&customUrl=${encodeURIComponent(FLASH_ER_RPC)}`;
