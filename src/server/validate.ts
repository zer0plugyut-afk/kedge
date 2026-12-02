import "server-only";
import { HttpError } from "./auth";
import { DEFAULT_SOURCE_CHAIN, isLiveEvmSourceChain, isLiveSourceChain } from "@/lib/chains";
import { getAddress, isAddress } from "viem";
import { DEFAULT_GUARD, type Guard } from "@/lib/risk/engine";

const num = (v: unknown, lo: number, hi: number, name: string) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < lo || n > hi) throw new HttpError(400, `${name} must be between ${lo} and ${hi}`);
  return n;
};

/** Guard settings from a signed payload, with hard bounds so a guard can never be set to drain the reserve. */
export function parseGuard(raw: unknown): Guard {
  const g = (raw ?? {}) as Partial<Record<keyof Guard, unknown>>;
  const out: Guard = {
    enabled: g.enabled === undefined ? DEFAULT_GUARD.enabled : !!g.enabled,
    warnHealth: num(g.warnHealth ?? DEFAULT_GUARD.warnHealth, 5, 95, "Warn health"),
    triggerHealth: num(g.triggerHealth ?? DEFAULT_GUARD.triggerHealth, 5, 90, "Trigger health"),
    maxLiqProbability: num(g.maxLiqProbability ?? DEFAULT_GUARD.maxLiqProbability, 0.01, 0.9, "Liquidation odds limit"),
    horizonMin: num(g.horizonMin ?? DEFAULT_GUARD.horizonMin, 5, 1440, "Horizon"),
    targetHealth: num(g.targetHealth ?? DEFAULT_GUARD.targetHealth, 10, 95, "Target health"),
    maxTopUp: num(g.maxTopUp ?? DEFAULT_GUARD.maxTopUp, 1, 50, "Max top-up"),
    dailyCap: num(g.dailyCap ?? DEFAULT_GUARD.dailyCap, 1, 200, "Daily cap"),
    cooldownMin: num(g.cooldownMin ?? DEFAULT_GUARD.cooldownMin, 1, 1440, "Cooldown"),
    sourceChain: isLiveSourceChain(g.sourceChain) ? g.sourceChain : DEFAULT_SOURCE_CHAIN,
    shadowPct: num(g.shadowPct ?? 0, -30, 30, "Shadow price shift"),
    fundingSource: g.fundingSource === "reserve" ? "reserve" : g.fundingSource === "solana" ? "solana" : "wallet",
    fallbackToReserve: g.fallbackToReserve === false ? false : true,
    evmAddress: parseEvmAddress(g.evmAddress),
    evmAllowanceCap: num(g.evmAllowanceCap ?? DEFAULT_GUARD.evmAllowanceCap, 0, 1000, "EVM allowance cap"),
    confidential: g.confidential === true,
    solanaCap: num(g.solanaCap ?? DEFAULT_GUARD.solanaCap, 1, 1000, "Solana allowance cap"),
  };
  if (out.triggerHealth >= out.targetHealth) throw new HttpError(400, "Target health must be above the trigger");
  if (out.warnHealth < out.triggerHealth) throw new HttpError(400, "Warn health must be at or above the trigger");
  if (out.maxTopUp > out.dailyCap) throw new HttpError(400, "Max top-up can't exceed the daily cap");
  if (!isLiveSourceChain(out.sourceChain)) throw new HttpError(400, "That source chain is not live on this deployment");
  if (out.fundingSource === "wallet") {
    if (!isLiveEvmSourceChain(out.sourceChain)) throw new HttpError(400, "Own-wallet funding is on Ethereum, Base or Arbitrum Sepolia");
    if (!out.evmAddress) throw new HttpError(400, "Connect an EVM wallet and approve a cap before saving own-wallet funding");
    if (out.evmAllowanceCap < 1) throw new HttpError(400, "EVM allowance cap must be at least 1 USDC");
  }
  return out;
}
function parseEvmAddress(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || !isAddress(v)) throw new HttpError(400, "EVM address is not valid");
  return getAddress(v);
}

export { num };
