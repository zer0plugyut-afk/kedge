import { decide, health, sigmaBlend, type Guard, type Position, type Side } from "./engine.ts";

/**
 * Backtest: open the same position at regular intervals through a CoinGecko price history and compare outcomes with
 * and without the guard. Top-ups land `delayBars` after the decision, to model bridging time. Pure and deterministic.
 */
export type BacktestInput = {
  prices: [number, number][];
  side: Side;
  leverage: number;
  mmr: number;
  margin: number;
  guard: Guard;
  entryEveryBars: number;
  holdBars: number;
  delayBars: number;
  sigmaWindow: number;
};
export type Trade = { openedAt: number; entry: number; unguarded: "survived" | "liquidated"; guarded: "survived" | "liquidated"; liquidatedAt: number | null; spent: number; topUps: number; minHealth: number };
export type BacktestResult = {
  trades: Trade[];
  liquidatedUnguarded: number;
  liquidatedGuarded: number;
  saved: number;
  topUps: number;
  spent: number;
  spentPerSave: number | null;
  falseAlarms: number;
};

export function backtest(x: BacktestInput): BacktestResult {
  const trades: Trade[] = [];
  const barMs = x.prices.length > 1 ? x.prices[1][0] - x.prices[0][0] : 3_600_000;
  const barsPerDay = Math.max(1, Math.round(86_400_000 / barMs));
  for (let i = x.sigmaWindow; i + 1 < x.prices.length; i += x.entryEveryBars) {
    const [openedAt, entry] = x.prices[i];
    const size = (x.margin * x.leverage) / entry;
    const base: Position = { side: x.side, size, entry, collateral: x.margin, mmr: x.mmr };
    const end = Math.min(x.prices.length - 1, i + x.holdBars);

    let unguarded: Trade["unguarded"] = "survived";
    for (let j = i; j <= end; j++) if (health(base, x.prices[j][1]) <= 0) { unguarded = "liquidated"; break; }

    let collateral = x.margin, spent = 0, topUps = 0, minHealth = 100, lastTopUp: number | null = null;
    let guarded: Trade["guarded"] = "survived", liquidatedAt: number | null = null;
    const pending: { at: number; usd: number }[] = [];
    const spentLog: { at: number; usd: number }[] = [];
    for (let j = i; j <= end; j++) {
      const [t, price] = x.prices[j];
      for (let k = pending.length - 1; k >= 0; k--) if (pending[k].at <= j) { collateral += pending[k].usd; pending.splice(k, 1); }
      const pos = { ...base, collateral };
      const h = health(pos, price);
      minHealth = Math.min(minHealth, h);
      if (h <= 0) { guarded = "liquidated"; liquidatedAt = t; break; }
      const sigma = sigmaBlend(x.prices.slice(Math.max(0, j - x.sigmaWindow), j + 1));
      const spent24h = spentLog.filter((s) => s.at > j - barsPerDay).reduce((a, s) => a + s.usd, 0);
      const d = decide(pos, { price, sigma, liquidity: null, fundingPerDay: null }, x.guard, { spent24h, lastTopUpAt: lastTopUp, now: t, reserve: Infinity, inFlight: pending.length > 0 });
      if (d.action === "top_up") {
        pending.push({ at: j + x.delayBars, usd: d.amount });
        spentLog.push({ at: j, usd: d.amount });
        spent += d.amount;
        topUps++;
        lastTopUp = t;
      }
    }
    trades.push({ openedAt, entry, unguarded, guarded, liquidatedAt, spent, topUps, minHealth });
  }
  const liquidatedUnguarded = trades.filter((t) => t.unguarded === "liquidated").length;
  const liquidatedGuarded = trades.filter((t) => t.guarded === "liquidated").length;
  const saved = trades.filter((t) => t.unguarded === "liquidated" && t.guarded === "survived").length;
  const spent = trades.reduce((a, t) => a + t.spent, 0);
  const falseAlarms = trades.filter((t) => t.unguarded === "survived" && t.topUps > 0).length;
  return { trades, liquidatedUnguarded, liquidatedGuarded, saved, topUps: trades.reduce((a, t) => a + t.topUps, 0), spent, spentPerSave: saved ? spent / saved : null, falseAlarms };
}
