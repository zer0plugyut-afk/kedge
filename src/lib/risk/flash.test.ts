import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_GUARD, decide, health, liquidationPrice } from "./engine.ts";
import { capTopUp, flashDeposit, toEnginePosition, type FlashPositionRaw } from "./flash-math.ts";

// An ETH long on Flash: 0.01 ETH (6 size decimals) at $2,500, $5 collateral, custody max leverage 100×, 0.1% close fee.
const raw: FlashPositionRaw = { market: "Hb7n", sizeAmount: 10_000, sizeUsd: 25, collateralUsd: 5, entryPrice: 2500, sizeDecimals: 6, openTime: 0, active: true };
const risk = { maxLeverage: 100, closeFeeRate: 0.001 };

test("a Flash position maps onto the engine with Flash's liquidation rule", () => {
  const p = toEnginePosition(raw, "long", risk);
  assert.equal(p.size, 0.01);
  assert.equal(p.collateral, 5);
  assert.ok(Math.abs(p.mmr - 0.011) < 1e-12); // 1 / max leverage + close fee
  // Liquidation where equity = size × price × mmr: 5 + 0.01(P − 2500) = 0.01 × P × 0.011
  const liq = liquidationPrice(p)!;
  assert.ok(Math.abs(5 + 0.01 * (liq - 2500) - 0.01 * liq * 0.011) < 1e-9);
  assert.ok(health(p, 2500) > 90);
});

test("caps: per-top-up cap, the rest of the daily cap, and nothing below a cent", () => {
  assert.equal(capTopUp(40, { maxTopUp: 25, dailyCap: 100, spent24h: 0 }), 25);
  assert.equal(capTopUp(40, { maxTopUp: 25, dailyCap: 100, spent24h: 90 }), 10);
  assert.equal(capTopUp(40, { maxTopUp: 25, dailyCap: 100, spent24h: 100 }), 0);
  assert.equal(capTopUp(0.004, { maxTopUp: 25, dailyCap: 100, spent24h: 0 }), 0);
  assert.equal(capTopUp(12.349, { maxTopUp: 25, dailyCap: 100, spent24h: 0 }), 12.34);
});

test("USDC already waiting in the ledger is not deposited again", () => {
  const caps = { maxTopUp: 25, dailyCap: 100, spent24h: 0 };
  assert.deepEqual(flashDeposit(10, 0, caps), { need: 10, amount: 10 });
  assert.deepEqual(flashDeposit(10, 4, caps), { need: 6, amount: 6 });
  assert.deepEqual(flashDeposit(10, 12, caps), { need: 0, amount: 0 });
});

test("a falling ETH price makes decide() ask for a top-up the keeper can size and cap", () => {
  const p = toEnginePosition(raw, "long", risk);
  const liq = liquidationPrice(p)!;
  const near = liq * 1.002; // ~$5 above liquidation: health well under the 30 trigger
  const d = decide(p, { price: near, sigma: null, liquidity: null, fundingPerDay: null }, DEFAULT_GUARD, { spent24h: 0, lastTopUpAt: null, now: Date.now(), reserve: 1000, inFlight: false });
  assert.equal(d.action, "top_up");
  const { amount } = flashDeposit(d.amount, 0, { maxTopUp: DEFAULT_GUARD.maxTopUp, dailyCap: DEFAULT_GUARD.dailyCap, spent24h: 0 });
  assert.ok(amount > 0 && amount <= DEFAULT_GUARD.maxTopUp);
});
