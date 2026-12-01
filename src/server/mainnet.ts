import "server-only";
import { marketById, type MarketId } from "@/lib/markets";
import { DEFAULT_GUARD, decide, fundingPerDay, type Decision, type Position } from "@/lib/risk/engine";
import { phoenixTrader, type PhoenixAccount } from "./phoenix";
import { marketSignals, type MarketSignals } from "./signals";
import { dryQuote, MAINNET_ORIGINS, type DryQuote, type MainnetOrigin } from "./intents";
import { velocityMainnetAccounts, VELOCITY_MAINNET, type VelocityMainnetAccount } from "./velocity-mainnet";

export const SAMPLE_TRADERS = [
  { venue: "phoenix" as const, wallet: "GAWeZrGTaW76ZKCBpi4FtVvwUUiP6u8JCuxwjBumAvrV", note: "Active Phoenix trader, used as the default on Phoenix watch" },
  { venue: "velocity" as const, wallet: "H6vnSMKRdy3rzE4ogpCnyd685ovxXUNfdRyxG93gJA4Z", note: "Velocity mainnet taker with a live SOL-PERP position (public Data API)" },
  { venue: "velocity" as const, wallet: "DSy9HciexPeNLtWEBGSm4pmocpbC6cGeqA5rff7Hf6E3", note: "Velocity mainnet leaderboard authority (public Data API)" },
];

export type DryDecision = {
  venue: "phoenix" | "velocity";
  account: string;
  market: string;
  side: "long" | "short";
  size: number;
  entry: number;
  collateral: number;
  venueHealth: number | null;
  venueLiquidation: number | null;
  action: Decision["action"];
  amount: number;
  reasons: string[];
  assessment: Decision["assessment"];
  inputs: {
    price: number;
    coingeckoPrice: number;
    sigma: number | null;
    vol1hPct: number | null;
    liquidityGrade: string | null;
    liquidityMultiplier: number | null;
    tradeFlowNetUsd: number | null;
    dexGapPct: number | null;
    dexGapCrossPct: number | null;
    fundingPerDay: number | null;
    mmr: number;
    marginSource: string;
  };
  dryRun: true;
};

function mapMarket(symbol: string): MarketId | null {
  const id = symbol.replace(/-PERP$/, "").replace(/^k/, "k");
  return marketById(id as MarketId) ? (id as MarketId) : marketById(symbol as MarketId) ? (symbol as MarketId) : null;
}

function fromSignals(s: MarketSignals, side: "long" | "short", notional: number) {
  return {
    price: s.price,
    coingeckoPrice: s.price,
    sigma: s.sigma,
    vol1hPct: s.vol1hPct,
    liquidityGrade: s.liquidity?.grade ?? null,
    liquidityMultiplier: s.liquidity?.multiplier ?? null,
    tradeFlowNetUsd: s.tradeFlow?.netUsd ?? null,
    dexGapPct: s.dexGapPct,
    dexGapCrossPct: s.dexGapCrossPct,
    fundingPerDay: funding(s, side, notional),
    mmr: s.mmr,
    marginSource: s.marginSource.replace("devnet", "mainnet (CoinGecko + venue specs)"),
  };
}

function funding(s: MarketSignals, side: "long" | "short", notional: number) {
  return s.fundingRatePct === null ? null : fundingPerDay(side, notional, s.fundingRatePct, s.fundingIntervalSeconds);
}

function run(p: Position, s: MarketSignals, extraReasons: string[]): { decision: Decision; inputs: DryDecision["inputs"] } {
  const notional = p.size * s.price;
  const inputs = fromSignals(s, p.side, notional);
  const decision = decide(p, { price: s.price, sigma: s.sigma, liquidity: s.liquidity, fundingPerDay: inputs.fundingPerDay }, DEFAULT_GUARD, {
    now: Date.now(),
    lastTopUpAt: null,
    spent24h: 0,
    reserve: DEFAULT_GUARD.dailyCap,
    inFlight: false,
  });
  decision.reasons = [...decision.reasons, ...extraReasons];
  return { decision, inputs };
}

export async function simulateMainnet(trader: string, origin: MainnetOrigin = "base") {
  const signed = false;
  const spent = false;
  const banner = "Mainnet mode is a dry run. Kedge never signs or sends a mainnet transaction, and it never spends funds.";

  const [phoenix, velocity] = await Promise.all([
    phoenixTrader(trader).catch((e) => ({ error: (e as Error).message } as const)),
    velocityMainnetAccounts(trader).catch((e) => ({ error: (e as Error).message } as const)),
  ]);
  const phx = Array.isArray(phoenix) ? phoenix : [];
  const vel = Array.isArray(velocity) ? velocity : [];
  const phxError = Array.isArray(phoenix) ? null : phoenix.error;
  const velError = Array.isArray(velocity) ? null : velocity.error;

  const needed = new Set<MarketId>();
  for (const a of phx) for (const p of a.positions) { const id = mapMarket(p.symbol); if (id) needed.add(id); }
  for (const a of vel) for (const p of a.positions) { const id = mapMarket(p.marketId); if (id) needed.add(id); }
  const signals = needed.size ? await marketSignals([...needed]) : {};

  const extra = [
    "Dry run: this decision is not executed.",
    "A live mainnet guard would need a per-user allowance (funds stay in the trader's wallet) and a deposit-only Velocity delegate — neither is built, and both would require funds Kedge will not commit.",
  ];
  const log: DryDecision[] = [];

  for (const a of phx) {
    const n = a.positions.filter((p) => p.notional > 0).length || 1;
    for (const p of a.positions) {
      if (p.notional <= 0) continue;
      const mid = mapMarket(p.symbol);
      const s = mid ? signals[mid] : undefined;
      if (!s) continue;
      const size = s.price > 0 ? p.notional / s.price : 0;
      const share = a.equity / n;
      const pos: Position = { side: p.side, size, entry: p.entry, collateral: share, mmr: s.mmr };
      const { decision, inputs } = run(pos, s, extra);
      log.push({
        venue: "phoenix", account: a.authority, market: p.symbol, side: p.side, size, entry: p.entry, collateral: share,
        venueHealth: a.health, venueLiquidation: p.liquidationPrice, action: decision.action, amount: decision.amount,
        reasons: decision.reasons, assessment: decision.assessment, inputs, dryRun: true,
      });
    }
  }

  for (const a of vel) {
    for (const p of a.positions) {
      const mid = mapMarket(p.marketId);
      const s = mid ? signals[mid] : undefined;
      if (!s) continue;
      const pos: Position = { side: p.side, size: p.size, entry: p.entry, collateral: a.collateral, mmr: s.mmr };
      const { decision, inputs } = run(pos, s, extra);
      log.push({
        venue: "velocity", account: a.accountId, market: p.symbol, side: p.side, size: p.size, entry: p.entry, collateral: a.collateral,
        venueHealth: a.health, venueLiquidation: p.liquidationPrice, action: decision.action, amount: decision.amount,
        reasons: decision.reasons, assessment: decision.assessment, inputs, dryRun: true,
      });
    }
  }

  const suggested = log.reduce((m, d) => Math.max(m, d.amount), 0);
  const quoteUsd = suggested >= 1 ? suggested : 10;
  const quoteNote = suggested >= 1
    ? `Dry 1Click quote sized to the largest suggested top-up (${quoteUsd.toFixed(2)} USDC). Nothing is paid.`
    : `No top-up was suggested, so this is an illustrative 10 USDC dry 1Click quote. Nothing is paid.`;
  const quotes: DryQuote[] = [];
  for (const o of ( [origin, ...MAINNET_ORIGINS.filter((x) => x !== origin)] as MainnetOrigin[])) {
    quotes.push(await dryQuote({ origin: o, usd: quoteUsd, recipient: trader }));
  }

  return {
    dryRun: true,
    signed,
    spent,
    banner,
    trader,
    samples: SAMPLE_TRADERS,
    phoenix: { ok: !phxError, error: phxError, accounts: phx as PhoenixAccount[] },
    velocity: { ok: !velError, error: velError, programId: VELOCITY_MAINNET.programId, dataApi: VELOCITY_MAINNET.dataApi, accounts: vel as VelocityMainnetAccount[] },
    decisions: log,
    quotes,
    quoteNote,
    guard: { triggerHealth: DEFAULT_GUARD.triggerHealth, warnHealth: DEFAULT_GUARD.warnHealth, maxLiqProbability: DEFAULT_GUARD.maxLiqProbability, maxTopUp: DEFAULT_GUARD.maxTopUp, dailyCap: DEFAULT_GUARD.dailyCap, horizonMin: DEFAULT_GUARD.horizonMin },
    path: {
      liveReadOnly: [
        "Phoenix public trader state (perp-api.phoenix.trade)",
        "Velocity mainnet open positions and collateral (data.velocity.exchange)",
        "CoinGecko Pro signals and the same decide() engine as testnet",
        "NEAR Intents 1Click quotes with dry: true (no deposit address, no payment)",
      ],
      needsFunds: [
        "The same per-user capped approve on mainnet USDC (already built on testnet; this mode never spends on mainnet)",
        "A Velocity mainnet deposit-only delegate, granted by the trader",
        "Live NEAR Intents settlement (dry: false) and a Solana USDC → Velocity margin deposit",
        "Mainnet RPC sends and any oracle or program fees",
      ],
    },
  };
}
