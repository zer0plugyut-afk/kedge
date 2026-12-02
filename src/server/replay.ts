import "server-only";
import { scenarioById, type Scenario } from "@/lib/scenarios";
import { coinCandlesRange, poolCandles, type Candle } from "./coingecko";
import { config } from "./config";
import { DEFAULT_GUARD, decide, health, liquidationPrice, sigmaBlend, type Guard, type Position } from "@/lib/risk/engine";
import { marketSignals } from "./signals";
import { store, type Step } from "./store";
import { busy, runTopUp, treasury } from "./topup";
import { shared } from "./global";

/**
 * Replay a past crash through the live guard. Prices are historical CoinGecko candles; the guard logic is the same
 * code the keeper runs. Top-ups can be REAL testnet top-ups into the demo Velocity account (the replay clock pauses
 * while one settles, about a minute, which fits inside one 5-minute candle in real time) or simulated, and every
 * top-up is labelled as one or the other.
 */
export type ReplayTopUp = { candleTime: number; amount: number; deposited: number; real: boolean; ok: boolean; steps: Step[] };
export type ReplayFrame = { time: number; open: number; high: number; low: number; close: number; health: number; margin: number; action: string };
export type ReplayState = {
  id: string;
  scenario: Scenario;
  status: "loading" | "running" | "topping-up" | "done" | "failed" | "stopped";
  realTopUps: boolean;
  startedAt: number;
  total: number;
  frames: ReplayFrame[];
  position: Position;
  liquidationPrice: number | null;
  unguarded: { liquidatedAt: number | null; price: number | null };
  guarded: { liquidatedAt: number | null };
  topUps: ReplayTopUp[];
  live: Step[] | null;
  reasons: string[];
  error: string | null;
  mmrSource: string;
};

const REAL_BUDGET = 60;
const REAL_COOLDOWN_MS = 10 * 60_000;
const R = shared("replay", () => ({ current: null as ReplayState | null, lastRealAt: 0, stopFlag: false }));

export const replayState = () => R.current;
export const replayGuard: Guard = { ...DEFAULT_GUARD, maxTopUp: 25, dailyCap: 120, cooldownMin: 5, horizonMin: 60 };

async function candles(s: Scenario): Promise<Candle[]> {
  if (s.source.kind === "coin") return coinCandlesRange(s.source.coingeckoId, s.fromSec, s.toSec);
  const out: Candle[] = [];
  let before = s.toSec;
  while (before > s.fromSec) {
    const batch = await poolCandles(s.source.pool, s.source.aggregate, 1000, before, s.source.token);
    if (!batch.length) break;
    out.push(...batch);
    before = batch[0].time - 1;
  }
  const seen = new Set<number>();
  return out.filter((c) => c.time >= s.fromSec && c.time <= s.toSec && !seen.has(c.time) && seen.add(c.time)).sort((a, b) => a.time - b.time);
}

export function stopReplay() {
  if (R.current && (R.current.status === "running" || R.current.status === "loading")) R.stopFlag = true;
}

export function startReplay(id: string, wantReal: boolean): ReplayState {
  const s = scenarioById(id);
  if (!s) throw new Error("Unknown scenario");
  if (R.current && ["loading", "running", "topping-up"].includes(R.current.status)) throw new Error("A replay is already running. Watch it, or wait for it to finish.");
  const realAllowed = wantReal && Date.now() - R.lastRealAt > REAL_COOLDOWN_MS;
  R.stopFlag = false;
  R.current = {
    id: `${s.id}-${Date.now()}`,
    scenario: s,
    status: "loading",
    realTopUps: realAllowed,
    startedAt: Date.now(),
    total: 0,
    frames: [],
    position: { side: s.side, size: 0, entry: 0, collateral: s.margin, mmr: 0.05 },
    liquidationPrice: null,
    unguarded: { liquidatedAt: null, price: null },
    guarded: { liquidatedAt: null },
    topUps: [],
    live: null,
    reasons: wantReal && !realAllowed ? ["Real top-ups are rate-limited to one replay every 10 minutes; this run simulates them (labelled)."] : [],
    error: null,
    mmrSource: "",
  };
  if (realAllowed) R.lastRealAt = Date.now();
  void run(R.current).catch((e) => {
    if (R.current) { R.current.status = "failed"; R.current.error = (e as Error).message; }
  });
  return R.current;
}

async function run(r: ReplayState) {
  const s = r.scenario;
  const [cs, sig] = await Promise.all([candles(s), marketSignals([s.market])]);
  if (cs.length < 10) throw new Error("CoinGecko returned too few candles for this window");
  const mmr = sig[s.market].mmr;
  r.mmrSource = sig[s.market].marginSource;
  const entry = cs[0].close;
  const base: Position = { side: s.side, size: (s.margin * s.leverage) / entry, entry, collateral: s.margin, mmr };
  r.position = base;
  r.liquidationPrice = liquidationPrice(base);
  r.total = cs.length;
  r.status = "running";
  const demo = config.demo().publicKey.toBase58();
  let realSpent = 0;
  let spent = 0;
  let lastTopUp: number | null = null;

  for (let i = 0; i < cs.length; i++) {
    if (R.stopFlag) { r.status = "stopped"; return; }
    const c = cs[i];
    const adverse = s.side === "long" ? c.low : c.high;
    if (r.unguarded.liquidatedAt === null && health(base, adverse) <= 0) r.unguarded = { liquidatedAt: c.time, price: adverse };
    const pos = { ...base, collateral: r.position.collateral };
    if (health(pos, adverse) <= 0) {
      r.guarded.liquidatedAt = c.time;
      r.frames.push({ ...c, health: 0, margin: pos.collateral, action: "liquidated" });
      break;
    }
    const sigma = sigmaBlend(cs.slice(Math.max(0, i - 24), i + 1).map((x) => [x.time * 1000, x.close]));
    const d = decide(pos, { price: c.close, sigma, liquidity: sig[s.market].liquidity, fundingPerDay: null }, replayGuard, { spent24h: spent, lastTopUpAt: lastTopUp, now: c.time * 1000, reserve: Infinity, inFlight: false });
    r.frames.push({ ...c, health: d.assessment.health, margin: pos.collateral, action: d.action });
    r.reasons = d.reasons;

    if (d.action === "top_up") {
      const real = r.realTopUps && realSpent + d.amount <= REAL_BUDGET && !busy.now;
      lastTopUp = c.time * 1000;
      spent += d.amount;
      if (real) {
        r.status = "topping-up";
        const res = await runTopUp(demo, null, d.amount, (steps) => (r.live = steps.map((x) => ({ ...x }))));
        realSpent += d.amount;
        r.position = { ...r.position, collateral: r.position.collateral + res.deposited };
        r.topUps.push({ candleTime: c.time, amount: d.amount, deposited: res.deposited, real: true, ok: res.ok, steps: res.steps });
        store.log({ wallet: demo, position_id: null, kind: "replay", action: res.ok ? "done" : "failed", title: `Replay ${s.title}: ${res.ok ? `real top-up ${res.deposited.toFixed(2)} dUSDT` : "top-up failed"}`, data: { scenario: s.id, candleTime: c.time, reasons: d.reasons, confidential: res.confidential, steps: res.steps } });
        r.live = null;
        r.status = "running";
      } else {
        r.position = { ...r.position, collateral: r.position.collateral + d.amount };
        r.topUps.push({ candleTime: c.time, amount: d.amount, deposited: d.amount, real: false, ok: true, steps: [] });
      }
    }
    await new Promise((res) => setTimeout(res, s.tickMs));
  }
  r.status = "done";
  store.log({
    wallet: demo,
    position_id: null,
    kind: "replay",
    action: r.guarded.liquidatedAt ? "liquidated" : "survived",
    title: `Replay ${s.title}: guarded position ${r.guarded.liquidatedAt ? "liquidated" : "survived"}, unguarded ${r.unguarded.liquidatedAt ? "liquidated" : "survived"}`,
    data: { scenario: s.id, topUps: r.topUps.map(({ steps: _s, ...t }) => t), spent },
  });
}

export async function replayBudget() {
  const t = await treasury().catch(() => null);
  return { reserve: t?.reserveUsdc ?? null, realBudget: REAL_BUDGET, cooldownLeftMs: Math.max(0, REAL_COOLDOWN_MS - (Date.now() - R.lastRealAt)) };
}
