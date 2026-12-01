import type { Position, Side } from "./engine";

/** Flash Trade risk math with no dependencies, shared by the server and the unit tests. */
export type FlashRisk = { maxLeverage: number; closeFeeRate: number };
export type FlashPositionRaw = { market: string; sizeAmount: number; sizeUsd: number; collateralUsd: number; entryPrice: number; sizeDecimals: number; openTime: number; active: boolean };

/** A Flash position as the shared risk engine sees it: maintenance ratio = 1 / max leverage + the close fee rate. */
export function toEnginePosition(p: FlashPositionRaw, side: Side, risk: FlashRisk): Position {
  const size = p.sizeAmount / 10 ** p.sizeDecimals;
  return { side, size, entry: p.entryPrice, collateral: p.collateralUsd, mmr: 1 / risk.maxLeverage + risk.closeFeeRate };
}

/**
 * What the keeper may deposit for one decision: the engine's amount minus USDC already waiting in the ledger, clipped
 * to the per-top-up cap and what is left of the rolling 24 h cap. 0 means send nothing.
 */
export function capTopUp(amount: number, caps: { maxTopUp: number; dailyCap: number; spent24h: number }): number {
  const room = Math.max(0, Math.min(caps.maxTopUp, caps.dailyCap - caps.spent24h));
  const out = Math.min(amount, room);
  return out >= 0.01 ? Math.floor(out * 100) / 100 : 0;
}

/** Engine amount → keeper deposit, after counting ledger USDC the owner hasn't moved into the position yet. */
export function flashDeposit(engineAmount: number, ledgerUsdc: number, caps: { maxTopUp: number; dailyCap: number; spent24h: number }): { need: number; amount: number } {
  const need = Math.max(0, Math.round((engineAmount - ledgerUsdc) * 100) / 100);
  return { need, amount: capTopUp(need, caps) };
}
