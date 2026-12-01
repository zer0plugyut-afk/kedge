import "server-only";
import { MARKETS, marketById, type Market, type MarketId } from "@/lib/markets";
import { phoenixTickers, poolTrades, prices, recentPrices, solanaPools, tradeFlow, type TradeFlow } from "./coingecko";
import { phoenixSpecs } from "./phoenix";
import { applyDexGap, fundingPerDay, liquidityGrade, measureDexGap, sigmaBlend, type DexGap, type Liquidity, type Pool } from "@/lib/risk/engine";
import { velocityMarkets } from "./velocity";

/**
 * Everything the keeper knows about a market, with where each number came from. Cached upstream, so the keeper and
 * every page view share the same CoinGecko calls.
 */
export type MarketSignals = {
  id: MarketId;
  price: number;
  change24h: number;
  priceUpdatedAt: number;
  sigma: number | null;
  vol1hPct: number | null;
  liquidity: Liquidity | null;
  pools: (Pool & { priceUsd: number })[];
  dexGapPct: number | null;
  dexGapCrossPct: number | null;
  dexGap: DexGap;
  fundingRatePct: number | null;
  fundingIntervalSeconds: number;
  openInterestUsd: number | null;
  tradeFlow: TradeFlow | null;
  mmr: number;
  maxLeverage: number;
  marginSource: string;
};

async function one(m: Market, spot: Record<string, { usd: number; change24h: number; updatedAt: number }>): Promise<MarketSignals> {
  const [series, pools, tickers, specs, vel] = await Promise.all([
    recentPrices(m.coingeckoId).catch(() => null),
    solanaPools(m.mint).catch(() => []),
    phoenixTickers().catch(() => ({}) as Awaited<ReturnType<typeof phoenixTickers>>),
    phoenixSpecs().catch(() => new Map()),
    m.velocityIndex !== undefined ? velocityMarkets().catch(() => null) : Promise.resolve(null),
  ]);
  const s = spot[m.coingeckoId];
  const price = (s?.usd ?? NaN) * m.multiplier;
  const sigma = series ? sigmaBlend(series) : null;
  const top = pools[0];
  const trades = top ? await poolTrades(top.address).catch(() => []) : [];
  const flow = top && trades.length ? tradeFlow(top.address, trades) : null;
  let liquidity = m.longTail && pools.length ? liquidityGrade(pools) : null;
  // A burst of sells on the lead pool in 15 minutes is the same kind of risk as a 5% hourly pool move: bump σ.
  if (liquidity && flow && top && flow.netUsd < 0 && Math.abs(flow.netUsd) >= top.reserveUsd * 0.03) {
    liquidity = {
      ...liquidity,
      multiplier: Math.round((liquidity.multiplier + 0.15) * 100) / 100,
      note: `${liquidity.note}; lead pool net-sold $${Math.round(Math.abs(flow.netUsd)).toLocaleString("en-US")} in ${flow.windowMin}m`,
    };
  }
  const gap = measureDexGap(s?.usd ?? 0, pools);
  liquidity = applyDexGap(liquidity, gap);
  const t = tickers[m.phoenix.toUpperCase()];
  const spec = specs.get(m.phoenix);
  const vm = m.velocityIndex !== undefined ? vel?.find((x) => x.index === m.velocityIndex) : undefined;
  return {
    id: m.id,
    price,
    change24h: s?.change24h ?? 0,
    priceUpdatedAt: s?.updatedAt ?? 0,
    sigma,
    vol1hPct: sigma === null ? null : sigma * Math.sqrt(60) * 100,
    liquidity,
    pools,
    dexGapPct: gap.vsAggregatePct,
    dexGapCrossPct: gap.crossPoolPct,
    dexGap: gap,
    fundingRatePct: t?.ratePct ?? null,
    fundingIntervalSeconds: spec?.fundingIntervalSeconds ?? 3600,
    openInterestUsd: t?.openInterestUsd ?? null,
    tradeFlow: flow,
    mmr: vm?.maintenanceRatio ?? spec?.maintenanceRatio ?? 0.05,
    maxLeverage: vm ? Math.floor(1 / vm.initialRatio) : (spec?.maxLeverage ?? 5),
    marginSource: vm ? `Velocity devnet ${vm.symbol} market account` : spec ? `Phoenix ${m.phoenix} market spec` : "default 5%",
  };
}

export async function marketSignals(ids: MarketId[] = MARKETS.map((m) => m.id)): Promise<Record<string, MarketSignals>> {
  const ms = ids.map((id) => marketById(id)!).filter(Boolean);
  const spot = await prices(ms.map((m) => m.coingeckoId));
  const rows = await Promise.all(ms.map((m) => one(m, spot)));
  return Object.fromEntries(rows.map((r) => [r.id, r]));
}

export const funding = (side: "long" | "short", notional: number, s: MarketSignals) =>
  s.fundingRatePct === null ? null : fundingPerDay(side, notional, s.fundingRatePct, s.fundingIntervalSeconds);
