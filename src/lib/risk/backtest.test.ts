import assert from "node:assert/strict";
import test from "node:test";
import { backtest } from "./backtest.ts";
import { DEFAULT_GUARD } from "./engine.ts";

const H = 3_600_000;
const series = (ps: number[]): [number, number][] => ps.map((p, i) => [i * H, p]);

test("a steady crash liquidates the unguarded long and the guard saves it", () => {
  const ps = [...Array(30).fill(100).map((p, i) => p + (i % 2 ? 0.3 : -0.3)), ...Array.from({ length: 20 }, (_, i) => 100 - i * 0.8)];
  const r = backtest({ prices: series(ps), side: "long", leverage: 8, mmr: 0.05, margin: 100, guard: { ...DEFAULT_GUARD, maxTopUp: 100, dailyCap: 1000, cooldownMin: 0 }, entryEveryBars: 100, holdBars: 40, delayBars: 1, sigmaWindow: 24 });
  assert.equal(r.trades.length, 1);
  assert.equal(r.trades[0].unguarded, "liquidated");
  assert.equal(r.trades[0].guarded, "survived");
  assert.equal(r.saved, 1);
  assert.ok(r.spent > 0);
});

test("caps are respected", () => {
  const ps = [...Array(30).fill(100), ...Array.from({ length: 30 }, (_, i) => 100 - i * 2)];
  const g = { ...DEFAULT_GUARD, maxTopUp: 10, dailyCap: 30, cooldownMin: 0 };
  const r = backtest({ prices: series(ps), side: "long", leverage: 8, mmr: 0.05, margin: 100, guard: g, entryEveryBars: 100, holdBars: 50, delayBars: 1, sigmaWindow: 24 });
  assert.ok(r.trades[0].spent <= 30 + 1e-9);
  assert.equal(r.trades[0].guarded, "liquidated");
});
