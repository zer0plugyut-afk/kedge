import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_GUARD, applyDexGap, decide, health, liquidationPrice, liquidityGrade, measureDexGap, normCdf, priceAtHealth, sigmaPerSqrtMinute, topUpForHealth, touchProbability, type Position } from "./engine.ts";

const long: Position = { side: "long", size: 10, entry: 100, collateral: 200, mmr: 0.05 };
const short: Position = { side: "short", size: 10, entry: 100, collateral: 200, mmr: 0.05 };
const close = (a: number | null, b: number, eps = 1e-6) => assert.ok(a !== null && Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("health matches equity and maintenance", () => {
  close(health(long, 100), 100 * (1 - 50 / 200));
  assert.equal(health(long, 80), 0); // equity 0
});

test("liquidation price makes maintenance equal equity", () => {
  const l = liquidationPrice(long)!;
  close(l, (10 * 100 - 200) / (10 * 0.95));
  close(health(long, l), 0, 1e-6);
  const s = liquidationPrice(short)!;
  close(s, (200 + 1000) / (10 * 1.05));
  close(health(short, s), 0, 1e-6);
});

test("priceAtHealth inverts health", () => {
  for (const h of [10, 30, 60]) {
    close(health(long, priceAtHealth(long, h)!), h, 1e-6);
    close(health(short, priceAtHealth(short, h)!), h, 1e-6);
  }
});

test("normCdf and touch probability", () => {
  close(normCdf(0), 0.5, 1e-7);
  close(normCdf(1.959964), 0.975, 1e-6);
  assert.equal(touchProbability(90, 95, "long", 0.001, 60), 1);
  const p = touchProbability(100, 90, "long", 0.002, 60);
  close(p, 2 * normCdf(-Math.log(100 / 90) / (0.002 * Math.sqrt(60))), 1e-9);
});

test("sigma from a series with known returns", () => {
  const s: [number, number][] = [[0, 100], [60_000, 101], [120_000, 100]];
  close(sigmaPerSqrtMinute(s)!, Math.sqrt((Math.log(1.01) ** 2 + Math.log(100 / 101) ** 2) / 2));
});

test("top-up lifts health exactly to the target", () => {
  const x = topUpForHealth(long, 90, 55)!;
  close(health({ ...long, collateral: long.collateral + x }, 90), 55, 0.05);
});

test("decide respects caps, cooldown and reserve", () => {
  const pol = { spent24h: 0, lastTopUpAt: null, now: 1e9, reserve: 1000, inFlight: false };
  const d = decide(long, { price: 86, sigma: 0.002, liquidity: null, fundingPerDay: null }, DEFAULT_GUARD, pol);
  assert.equal(d.action, "top_up");
  assert.ok(d.amount <= DEFAULT_GUARD.maxTopUp);
  assert.equal(decide(long, { price: 86, sigma: 0.002, liquidity: null, fundingPerDay: null }, DEFAULT_GUARD, { ...pol, lastTopUpAt: 1e9 - 1000 }).action, "blocked");
  assert.equal(decide(long, { price: 86, sigma: 0.002, liquidity: null, fundingPerDay: null }, DEFAULT_GUARD, { ...pol, spent24h: 100 }).action, "blocked");
  assert.equal(decide(long, { price: 86, sigma: 0.002, liquidity: null, fundingPerDay: null }, DEFAULT_GUARD, { ...pol, reserve: 0 }).action, "blocked");
  assert.equal(decide(long, { price: 100, sigma: 0.0001, liquidity: null, fundingPerDay: null }, DEFAULT_GUARD, pol).action, "hold");
});

test("liquidity grade scales thin pools", () => {
  const g = liquidityGrade([{ dex: "orca", name: "X/SOL", address: "a", reserveUsd: 90_000, volume24hUsd: 1, change1hPct: -7 }]);
  assert.equal(g.grade, "D");
  assert.equal(g.multiplier, 1.75);
});

test("odds-based sizing moves liquidation far enough", async () => {
  const { topUpForOdds } = await import("./engine.ts");
  const x = topUpForOdds(long, 90, 0.008, 60, 0.05)!;
  assert.ok(x > 0);
  const p2 = { ...long, collateral: long.collateral + x };
  assert.ok(touchProbability(90, liquidationPrice(p2), "long", 0.008, 60) <= 0.05 + 1e-9);
});

test("sigmaBlend picks up a fast regime", async () => {
  const { sigmaBlend } = await import("./engine.ts");
  const calm: [number, number][] = Array.from({ length: 30 }, (_, i) => [i * 300_000, 100 + (i % 2 ? 0.1 : -0.1)]);
  const shock: [number, number][] = [...calm, [30 * 300_000, 95], [31 * 300_000, 88]];
  assert.ok(sigmaBlend(shock)! > sigmaPerSqrtMinute(shock)!);
});

test("dex gap measures aggregate vs each pool and cross-pool divergence", () => {
  const gap = measureDexGap(10, [
    { dex: "orca", name: "A", address: "a", reserveUsd: 1000, volume24hUsd: 1, change1hPct: 0, priceUsd: 10.2 },
    { dex: "raydium", name: "B", address: "b", reserveUsd: 800, volume24hUsd: 1, change1hPct: 0, priceUsd: 9.8 },
    { dex: "meteora", name: "C", address: "c", reserveUsd: 500, volume24hUsd: 1, change1hPct: 0, priceUsd: 10.0 },
  ]);
  close(gap.vsAggregatePct, 2);
  close(gap.crossPoolPct, (10.2 - 9.8) / 10 * 100);
  assert.deepEqual(gap.widePair, { low: "raydium", high: "orca" });
  const liq = liquidityGrade(gap.pools.map((p) => ({ dex: p.dex, name: p.name, address: p.address, reserveUsd: p.reserveUsd, volume24hUsd: 1, change1hPct: 0 })));
  const bumped = applyDexGap(liq, gap)!;
  assert.ok(bumped.multiplier > liq.multiplier);
  assert.match(bumped.note, /disagree|aggregate/i);
  const calm = measureDexGap(10, [
    { dex: "orca", name: "A", address: "a", reserveUsd: 1000, volume24hUsd: 1, change1hPct: 0, priceUsd: 10.01 },
    { dex: "raydium", name: "B", address: "b", reserveUsd: 800, volume24hUsd: 1, change1hPct: 0, priceUsd: 9.99 },
  ]);
  assert.equal(applyDexGap(liq, calm)!.multiplier, liq.multiplier);
});
