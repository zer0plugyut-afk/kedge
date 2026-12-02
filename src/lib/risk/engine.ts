import type { SourceChainId } from "@/lib/chains";
/**
 * Kedge's risk engine. Pure functions only: no network, no clock, no state, so every number on screen can be
 * re-derived from its inputs (they are stored with each decision).
 *
 * Margin model (Velocity / Drift v2, and Phoenix's maintenance margin):
 *   equity      = collateral + unrealized PnL
 *   maintenance = |size| × price × mmr
 *   health      = 100 × (1 − maintenance / equity), floored at 0; liquidation starts at 0.
 */

export type Side = "long" | "short";
export type Position = { side: Side; size: number; entry: number; collateral: number; mmr: number };

export const pnl = (p: Position, price: number) => (p.side === "long" ? p.size * (price - p.entry) : p.size * (p.entry - price));
export const equity = (p: Position, price: number) => p.collateral + pnl(p, price);
export const maintenance = (p: Position, price: number) => Math.abs(p.size) * price * p.mmr;

export function health(p: Position, price: number): number {
  const eq = equity(p, price);
  if (eq <= 0) return 0;
  return Math.min(100, Math.max(0, 100 * (1 - maintenance(p, price) / eq)));
}

/** The price where health would equal `h` (0 = liquidation). Null if no positive price gets there. */
export function priceAtHealth(p: Position, h: number): number | null {
  const k = 1 - h / 100;
  const { size: s, entry: e, collateral: c, mmr: m } = p;
  const price = p.side === "long" ? ((s * e - c) * k) / (s * (k - m)) : ((c + s * e) * k) / (s * (k + m));
  return Number.isFinite(price) && price > 0 ? price : null;
}
export const liquidationPrice = (p: Position) => priceAtHealth(p, 0);

/** Standard normal CDF (Abramowitz & Stegun 7.1.26, |error| < 1.5e-7). */
export function normCdf(x: number): number {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/**
 * Realized volatility per √minute from a price series ([unix ms, price], any spacing): σ² = mean(r² / Δt).
 * Returns null with fewer than 3 usable points.
 */
export function sigmaPerSqrtMinute(series: [number, number][]): number | null {
  let sum = 0, n = 0;
  for (let i = 1; i < series.length; i++) {
    const [t0, p0] = series[i - 1], [t1, p1] = series[i];
    const dt = (t1 - t0) / 60_000;
    if (dt <= 0 || p0 <= 0 || p1 <= 0) continue;
    const r = Math.log(p1 / p0);
    sum += (r * r) / dt;
    n++;
  }
  return n >= 2 ? Math.sqrt(sum / n) : null;
}

/**
 * Volatility that reacts to a fast regime: the larger of the long-window estimate and the last `fast` intervals.
 * A cascade shows up in the short window minutes before it dominates a 24-hour average.
 */
export function sigmaBlend(series: [number, number][], fast = 6): number | null {
  const slow = sigmaPerSqrtMinute(series);
  const quick = series.length > fast + 1 ? sigmaPerSqrtMinute(series.slice(-(fast + 1))) : null;
  return slow === null ? quick : quick === null ? slow : Math.max(slow, quick);
}

/**
 * Probability that price touches `level` within `minutes`, for a driftless log-price random walk with volatility σ
 * per √minute (reflection principle: P = 2 × Φ(−d / σ√t), d = |ln(level / price)|). 1 if the level is already crossed.
 */
export function touchProbability(price: number, level: number | null, side: Side, sigma: number, minutes: number): number {
  if (level === null) return 0;
  const crossed = side === "long" ? price <= level : price >= level;
  if (crossed) return 1;
  if (sigma <= 0 || minutes <= 0) return 0;
  const d = Math.abs(Math.log(level / price));
  return Math.min(1, 2 * normCdf(-d / (sigma * Math.sqrt(minutes))));
}

export type Pool = { dex: string; name: string; address: string; reserveUsd: number; volume24hUsd: number; change1hPct: number };
export type Liquidity = { grade: "A" | "B" | "C" | "D"; depthUsd: number; volume24hUsd: number; multiplier: number; maxMove1hPct: number; note: string };

/**
 * Long-tail liquidity grade from CoinGecko onchain pools (Orca, Meteora, Raydium, …). Thin, fast-moving pools mean the
 * oracle can gap, so σ is scaled up before it feeds the liquidation odds.
 */
export function liquidityGrade(pools: Pool[]): Liquidity {
  const depthUsd = pools.reduce((s, p) => s + p.reserveUsd, 0);
  const volume24hUsd = pools.reduce((s, p) => s + p.volume24hUsd, 0);
  const maxMove1hPct = pools.reduce((m, p) => Math.max(m, Math.abs(p.change1hPct)), 0);
  const grade = depthUsd >= 5_000_000 ? "A" : depthUsd >= 1_000_000 ? "B" : depthUsd >= 150_000 ? "C" : "D";
  let multiplier = { A: 1, B: 1.15, C: 1.35, D: 1.6 }[grade];
  if (maxMove1hPct >= 5) multiplier += 0.15;
  const note = `$${Math.round(depthUsd).toLocaleString("en-US")} of pool depth across ${pools.length} pool${pools.length === 1 ? "" : "s"}${maxMove1hPct >= 5 ? `, one moved ${maxMove1hPct.toFixed(1)}% in the last hour` : ""}`;
  return { grade, depthUsd, volume24hUsd, multiplier: Math.round(multiplier * 100) / 100, maxMove1hPct, note };
}

/**
 * Funding cost per day in USD. `ratePctPerInterval` is CoinGecko's derivatives `funding_rate` (percent per funding
 * interval); longs pay when it is positive. Negative means the position earns funding.
 */
export function fundingPerDay(side: Side, notional: number, ratePctPerInterval: number, intervalSeconds: number): number {
  const perDay = (ratePctPerInterval / 100) * notional * (86_400 / intervalSeconds);
  return side === "long" ? perDay : -perDay;
}

export type Guard = {
  enabled: boolean;
  /** Warn below this health. */
  warnHealth: number;
  /** Top up below this health… */
  triggerHealth: number;
  /** …or when the chance of touching liquidation within `horizonMin` is at least this (0–1). */
  maxLiqProbability: number;
  horizonMin: number;
  /** Size each top-up to bring health back to this. */
  targetHealth: number;
  /** Largest single top-up and most per rolling 24 h, in USD (dUSDT). */
  maxTopUp: number;
  dailyCap: number;
  cooldownMin: number;
  sourceChain: SourceChainId;
  /** Shadow price: shift the CoinGecko price by this percent before deciding (0 = off). Clearly labelled in the UI. */
  shadowPct: number;
  fundingSource: "wallet" | "reserve" | "solana";
  fallbackToReserve: boolean;
  evmAddress: string | null;
  evmAllowanceCap: number;
  /** Confidential mode: Tidepool quotes use confidentiality "basic", so no public tx links the funding EVM wallet to the Solana payout. Default off (public). */
  confidential: boolean;
  /** "solana" funding: the dUSDT allowance (SPL Approve) the user gave the keeper. The on-chain delegated amount is the source of truth. */
  solanaCap: number;
};

export const DEFAULT_GUARD: Guard = {
  enabled: true,
  warnHealth: 50,
  triggerHealth: 30,
  maxLiqProbability: 0.15,
  horizonMin: 60,
  targetHealth: 55,
  maxTopUp: 25,
  dailyCap: 100,
  cooldownMin: 3,
  sourceChain: "near-testnet",
  shadowPct: 0,
  fundingSource: "wallet",
  fallbackToReserve: true,
  evmAddress: null,
  evmAllowanceCap: 50,
  confidential: false,
  solanaCap: 50,
};

/** Smallest top-up (USD) that lifts health to `target`, or null if no amount up to `cap` can. */
export function topUpForHealth(p: Position, price: number, target: number, cap = 1e9): number | null {
  if (health(p, price) >= target) return 0;
  // health(c) is increasing in collateral: equity needed = maintenance / (1 − target/100).
  const need = maintenance(p, price) / (1 - target / 100) - equity(p, price);
  if (!Number.isFinite(need) || need > cap) return null;
  return Math.max(0, Math.ceil(need * 100) / 100);
}

/**
 * Smallest top-up (USD) that pushes the chance of touching liquidation within `minutes` down to `target`, by binary
 * search over added collateral (the liquidation price moves away as collateral grows). Null if `cap` isn't enough.
 */
export function topUpForOdds(p: Position, price: number, sigma: number, minutes: number, target: number, cap = 1e6): number | null {
  const odds = (x: number) => touchProbability(price, liquidationPrice({ ...p, collateral: p.collateral + x }), p.side, sigma, minutes);
  if (odds(0) <= target) return 0;
  if (odds(cap) > target) return null;
  let lo = 0, hi = cap;
  for (let i = 0; i < 60 && hi - lo > 0.005; i++) {
    const mid = (lo + hi) / 2;
    if (odds(mid) <= target) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi * 100) / 100;
}

export type Signals = { price: number; sigma: number | null; liquidity: Liquidity | null; fundingPerDay: number | null };
export type Policy = { spent24h: number; lastTopUpAt: number | null; now: number; reserve: number; inFlight: boolean };
export type Assessment = {
  health: number;
  liquidationPrice: number | null;
  triggerPrice: number | null;
  warnPrice: number | null;
  distancePct: number | null;
  sigmaEffective: number | null;
  liqProbability: number;
  equity: number;
  maintenance: number;
};
export type Decision = { action: "hold" | "warn" | "top_up" | "blocked"; amount: number; reasons: string[]; assessment: Assessment };

export function assess(p: Position, s: Signals, g: Guard): Assessment {
  const liq = liquidationPrice(p);
  const sigmaEffective = s.sigma === null ? null : s.sigma * (s.liquidity?.multiplier ?? 1);
  return {
    health: health(p, s.price),
    liquidationPrice: liq,
    triggerPrice: priceAtHealth(p, g.triggerHealth),
    warnPrice: priceAtHealth(p, g.warnHealth),
    distancePct: liq === null ? null : (Math.abs(s.price - liq) / s.price) * 100,
    sigmaEffective,
    liqProbability: sigmaEffective === null ? 0 : touchProbability(s.price, liq, p.side, sigmaEffective, g.horizonMin),
    equity: equity(p, s.price),
    maintenance: maintenance(p, s.price),
  };
}

/** What the keeper should do now. Every limit that cuts or blocks a top-up is named in `reasons`. */
export function decide(p: Position, s: Signals, g: Guard, pol: Policy): Decision {
  const a = assess(p, s, g);
  const reasons: string[] = [];
  const healthTrigger = a.health < g.triggerHealth;
  const oddsTrigger = a.liqProbability >= g.maxLiqProbability;
  if (!healthTrigger && !oddsTrigger) {
    if (a.health < g.warnHealth) return { action: "warn", amount: 0, reasons: [`Health ${a.health.toFixed(1)} is under the warn line ${g.warnHealth}.`], assessment: a };
    return { action: "hold", amount: 0, reasons: [`Health ${a.health.toFixed(1)}; ${(a.liqProbability * 100).toFixed(1)}% chance of touching liquidation within ${g.horizonMin} min.`], assessment: a };
  }
  if (healthTrigger) reasons.push(`Health ${a.health.toFixed(1)} is under the trigger ${g.triggerHealth}.`);
  if (oddsTrigger) reasons.push(`${(a.liqProbability * 100).toFixed(1)}% chance of touching liquidation within ${g.horizonMin} min (limit ${(g.maxLiqProbability * 100).toFixed(0)}%).`);
  const block = (why: string): Decision => ({ action: "blocked", amount: 0, reasons: [...reasons, why], assessment: a });
  if (!g.enabled) return block("The guard is paused.");
  if (pol.inFlight) return block("A top-up is already on its way.");
  if (pol.lastTopUpAt !== null && pol.now - pol.lastTopUpAt < g.cooldownMin * 60_000) return block(`Cooldown: the last top-up was under ${g.cooldownMin} min ago.`);

  const forHealth = topUpForHealth(p, s.price, g.targetHealth) ?? Infinity;
  // Aim the odds at half the limit so the next candle doesn't re-trigger straight away.
  const forOdds = a.sigmaEffective === null ? 0 : (topUpForOdds(p, s.price, a.sigmaEffective, g.horizonMin, g.maxLiqProbability / 2) ?? Infinity);
  let amount = Math.max(forHealth, forOdds, 1);
  const goal = forOdds > forHealth ? `cut the liquidation odds to ${((g.maxLiqProbability / 2) * 100).toFixed(1)}%` : `bring health back to ${g.targetHealth}`;
  if (amount > g.maxTopUp) { reasons.push(`${Number.isFinite(amount) ? `Needs ${amount.toFixed(2)}` : "Needs more than any cap"} to ${goal}; capped at the per-top-up limit ${g.maxTopUp}.`); amount = g.maxTopUp; }
  else reasons.push(`Sized ${amount.toFixed(2)} to ${goal}.`);
  const left = g.dailyCap - pol.spent24h;
  if (left < 1) return block(`Daily cap reached (${pol.spent24h.toFixed(2)} of ${g.dailyCap} in 24 h).`);
  if (amount > left) { reasons.push(`Cut to ${left.toFixed(2)}: the rest of the daily cap.`); amount = left; }
  if (pol.reserve < amount) return block(`The reserve holds ${pol.reserve.toFixed(2)}, less than the ${amount.toFixed(2)} needed.`);
  return { action: "top_up", amount: Math.round(amount * 100) / 100, reasons, assessment: a };
}


/**
 * CoinGecko's aggregate /simple/price versus each Orca, Meteora and Raydium pool price from the onchain
 * endpoints, plus how far those pools disagree with each other. Both numbers can scale σ before decide().
 */
export type DexGap = {
  vsAggregatePct: number | null;
  crossPoolPct: number | null;
  leadDex: string | null;
  widePair: { low: string; high: string } | null;
  pools: { dex: string; name: string; address: string; priceUsd: number; reserveUsd: number; vsAggregatePct: number | null }[];
};

export function measureDexGap(aggregateUsd: number, pools: (Pool & { priceUsd: number })[]): DexGap {
  const rows = pools.filter((p) => Number.isFinite(p.priceUsd) && p.priceUsd > 0);
  const listed = rows.map((p) => ({
    dex: p.dex,
    name: p.name,
    address: p.address,
    priceUsd: p.priceUsd,
    reserveUsd: p.reserveUsd,
    vsAggregatePct: aggregateUsd > 0 ? ((p.priceUsd - aggregateUsd) / aggregateUsd) * 100 : null,
  }));
  const lead = listed[0] ?? null;
  const prices = listed.map((p) => p.priceUsd);
  let crossPoolPct: number | null = null;
  let widePair: { low: string; high: string } | null = null;
  if (prices.length >= 2) {
    const lo = listed.reduce((a, b) => (a.priceUsd <= b.priceUsd ? a : b));
    const hi = listed.reduce((a, b) => (a.priceUsd >= b.priceUsd ? a : b));
    const mid = (lo.priceUsd + hi.priceUsd) / 2;
    crossPoolPct = mid > 0 ? ((hi.priceUsd - lo.priceUsd) / mid) * 100 : null;
    widePair = { low: lo.dex, high: hi.dex };
  }
  return {
    vsAggregatePct: lead?.vsAggregatePct ?? null,
    crossPoolPct,
    leadDex: lead?.dex ?? null,
    widePair,
    pools: listed,
  };
}

/** Bump the liquidity σ-multiplier when pools disagree with each other or with CoinGecko's aggregate. */
export function applyDexGap(liq: Liquidity | null, gap: DexGap): Liquidity | null {
  if (!liq) return liq;
  let extra = 0;
  const bits: string[] = [];
  if (gap.crossPoolPct != null && gap.crossPoolPct >= 1) {
    extra += 0.15;
    const pair = gap.widePair ? `${gap.widePair.low} vs ${gap.widePair.high}` : "pools";
    bits.push(`${pair} prices disagree by ${gap.crossPoolPct.toFixed(2)}%`);
  }
  if (gap.vsAggregatePct != null && Math.abs(gap.vsAggregatePct) >= 1.5) {
    extra += 0.1;
    bits.push(`lead ${gap.leadDex ?? "pool"} is ${gap.vsAggregatePct.toFixed(2)}% from CoinGecko's aggregate`);
  }
  if (!extra) return liq;
  return { ...liq, multiplier: Math.round((liq.multiplier + extra) * 100) / 100, note: `${liq.note}; ${bits.join("; ")}` };
}
