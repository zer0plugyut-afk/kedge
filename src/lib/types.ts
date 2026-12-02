import type { SourceChainId } from "@/lib/chains";
/** Shapes the API returns (kept in one place so client code stays typed without importing server modules). */
export type Side = "long" | "short";
export type Guard = {
  enabled: boolean;
  warnHealth: number;
  triggerHealth: number;
  maxLiqProbability: number;
  horizonMin: number;
  targetHealth: number;
  maxTopUp: number;
  dailyCap: number;
  cooldownMin: number;
  sourceChain: SourceChainId;
  shadowPct: number;
  /** Primary path: pull from the user's approved EVM wallet. "reserve" is the labelled testnet/demo fallback. */
  fundingSource: "wallet" | "reserve" | "solana";
  /** If the user's allowance or balance is too low, use the shared testnet reserve. Default true. */
  fallbackToReserve: boolean;
  /** User's EVM address, required when fundingSource is "wallet". */
  evmAddress: string | null;
  /** Cap the user approved, in USDC. On-chain allowance is the source of truth for what's left. */
  evmAllowanceCap: number;
  /** Confidential mode: Tidepool quotes use confidentiality "basic", so no public tx links the funding EVM wallet to the Solana payout. Default off (public). */
  confidential: boolean;
  /** "solana" funding: the dUSDT allowance (SPL Approve) the user gave the keeper. The on-chain delegated amount is the source of truth. */
  solanaCap: number;
};
export type TxRef = { label: string; url: string; hash: string };
export type Step = { label: string; state: "wait" | "now" | "done" | "fail"; detail?: string; txs?: TxRef[] };
export type Assessment = { health: number; liquidationPrice: number | null; triggerPrice: number | null; warnPrice?: number | null; liqProbability: number; distancePct: number | null; equity: number; maintenance: number; sigmaEffective?: number | null };
export type Decision = { action: "hold" | "warn" | "top_up" | "blocked"; amount: number; reasons: string[]; assessment: Assessment };
export type Inputs = {
  market: string;
  price: number;
  coingeckoPrice: number;
  sigma: number | null;
  vol1hPct: number | null;
  liquidityGrade: string | null;
  liquidityMultiplier: number | null;
  fundingPerDay: number | null;
  tradeFlowNetUsd: number | null;
  mmr: number;
  marginSource: string;
  margin: number;
  size: number;
  entry: number;
  side: Side;
  collateralOnChain: number | null;
  delegateOk: boolean;
};
export type Position = {
  id: number;
  wallet: string;
  market: string;
  side: Side;
  size: number;
  entry: number;
  margin: number;
  opened_at: number;
  closed_at: number | null;
  close_price: number | null;
  close_reason: string | null;
  live: { at: number; price: number; shadowPct: number; decision: Decision; inputs: Inputs; assessment: Assessment } | null;
};
export type TopUp = { id: number; wallet: string; position_id: number | null; amount: number; status: "running" | "done" | "failed"; steps: Step[]; started_at: number; finished_at: number | null; confidential?: number | boolean };
export type Account = {
  wallet: string;
  keeper: string;
  isDemo: boolean;
  velocity: { authority: string; user: string; exists: boolean; delegate: string | null; collateral: number; name: string };
  delegateOk: boolean;
  balances: { sol: number; dusdt: number };
  guard: Guard & { saved: boolean };
  positions: Position[];
  allocated: number;
  free: number;
  spent24h: number;
  topUps: TopUp[];
};
export type Pool = { dex: string; name: string; address: string; reserveUsd: number; volume24hUsd: number; change1hPct: number; priceUsd: number };
export type Signals = {
  id: string;
  price: number;
  change24h: number;
  priceUpdatedAt: number;
  sigma: number | null;
  vol1hPct: number | null;
  liquidity: { grade: string; depthUsd: number; volume24hUsd: number; multiplier: number; maxMove1hPct: number; note: string } | null;
  pools: Pool[];
  dexGapPct: number | null;
  dexGapCrossPct: number | null;
  dexGap: { vsAggregatePct: number | null; crossPoolPct: number | null; leadDex: string | null; widePair: { low: string; high: string } | null; pools: { dex: string; name: string; address: string; priceUsd: number; reserveUsd: number; vsAggregatePct: number | null }[] } | null;
  fundingRatePct: number | null;
  fundingIntervalSeconds: number;
  openInterestUsd: number | null;
  tradeFlow: { pool: string; trades: number; windowMin: number; buyUsd: number; sellUsd: number; netUsd: number; largestUsd: number; lastAt: number | null } | null;
  mmr: number;
  maxLeverage: number;
  marginSource: string;
};
export type MarketRow = { id: string; name: string; coingeckoId: string; multiplier: number; mint: string; velocityIndex?: number; phoenix: string; longTail: boolean; color: string; signals: Signals | null };
export type Event = { id: number; wallet: string; position_id: number | null; at: number; kind: string; action: string; title: string; data: Record<string, unknown> };
export type SourceReserve = { id: string; label: string; short: string; live: boolean; note: string; usdc: number | null; gas: number | null; address: string | null };
export type Status = {
  keeper: { started: number; lastCycle: number; cycles: number; lastError: string | null; cycleMs: number; topUpInFlight: boolean };
  treasury: { reserveUsdc: number | null; reserveAccount: string; evmAddress: string | null; sources: SourceReserve[]; keeper: string; keeperSol: number | null; keeperDusdt: number | null };
  demoWallet: string;
  velocity: { programId: string; markets: { index: number; symbol: string; maintenanceRatio: number; initialRatio: number; oraclePrice: number; oracleSlot: number; currentSlot: number; oracleAgeHours: number }[]; staleOracleTx: string; refusedWithdrawTx: string };
  coingeckoCalls: number;
  recentTopUps: TopUp[];
};
export type Candle = { time: number; open: number; high: number; low: number; close: number; volume?: number };
