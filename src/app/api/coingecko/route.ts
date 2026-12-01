import { route } from "@/server/auth";
import { coingeckoUsage } from "@/server/coingecko";
import { marketSignals } from "@/server/signals";
import { MARKETS } from "@/lib/markets";

export const dynamic = "force-dynamic";

const CATALOG = [
  { family: "simple_price", path: "/simple/price", usedFor: "Live USD price for health, equity and distance to liquidation. Shared by every user, cached 10 s.", drives: "When to act, how far price is from liquidation." },
  { family: "market_chart", path: "/coins/{id}/market_chart?days=1", usedFor: "≈288 five-minute closes over 24 h → realized σ, blended with the last 30 minutes.", drives: "Liquidation odds within the horizon." },
  { family: "market_chart_range", path: "/coins/{id}/market_chart/range", usedFor: "Hourly closes for 2–90 day windows, daily above 90 days (as far as CoinGecko keeps it — BTC daily OHLC from 2013, SOL from 2020).", drives: "Backtests: liquidations with vs without the guard." },
  { family: "ohlc", path: "/coins/{id}/ohlc", usedFor: "OHLC candles (30-min to daily, including days=max) for longer charts.", drives: "The chart a trader reads; not the 15 s trigger (that's simple/price + 5-min vol)." },
  { family: "ohlc_range", path: "/coins/{id}/ohlc/range", usedFor: "Hourly or daily OHLC over an exact window (Analyst / Pro).", drives: "Charts and crash-window inspection." },
  { family: "token_pools", path: "/onchain/networks/solana/tokens/{mint}/pools", usedFor: "Orca, Meteora and Raydium pools where the token is the base; spoofed reserves are filtered out.", drives: "Liquidity grade A–D and the σ multiplier (1.0–1.6, +0.15 if a pool moved 5% in an hour)." },
  { family: "pool_ohlcv", path: "/onchain/networks/solana/pools/{pool}/ohlcv/minute", usedFor: "5-minute DEX candles in USD, back to at least Oct 2025.", drives: "The 24 h chart and crash replays (the 10 Oct 2025 FARTCOIN and SOL scenarios)." },
  { family: "pool_trades", path: "/onchain/networks/solana/pools/{pool}/trades", usedFor: "Recent GeckoTerminal trades on the lead pool.", drives: "15-minute net buy/sell flow. A net sell ≥ 3% of pool reserve bumps the σ multiplier, same as a 5% hourly move." },
  { family: "derivatives_exchange", path: "/derivatives/exchanges/phoenix", usedFor: "Phoenix perp funding rate, open interest and index vs last.", drives: "Funding cost per day on the position, shown in every decision." },
] as const;

/** Catalog of every CoinGecko endpoint Kedge uses, with live numbers and cache stats. No fluff endpoints. */
export const GET = route(async () => {
  const [usage, signals] = await Promise.all([coingeckoUsage(), marketSignals()]);
  const live = MARKETS.map((m) => {
    const s = signals[m.id];
    return {
      market: m.id,
      coingeckoId: m.coingeckoId,
      price: s?.price ?? null,
      change24h: s?.change24h ?? null,
      vol1hPct: s?.vol1hPct ?? null,
      liquidity: s?.liquidity ?? null,
      dexGapPct: s?.dexGapPct ?? null,
      fundingRatePct: s?.fundingRatePct ?? null,
      openInterestUsd: s?.openInterestUsd ?? null,
      tradeFlow: s?.tradeFlow ?? null,
      leadPool: s?.pools[0] ? { dex: s.pools[0].dex, name: s.pools[0].name, reserveUsd: s.pools[0].reserveUsd } : null,
    };
  });
  const endpoints = CATALOG.map((c) => ({ ...c, stats: usage.endpoints.find((e) => e.family === c.family) ?? null }));
  return {
    attribution: "Data by CoinGecko API",
    base: "https://pro-api.coingecko.com/api/v3",
    auth: "x-cg-pro-api-key (Analyst / Pro). The key is never returned.",
    websocket: "Not used. A 15-second keeper already shares a 10-second REST cache; a WebSocket would not change a decision and would add a second live connection on a single replica.",
    originCalls: usage.originCalls,
    cacheHits: usage.cacheHits,
    bootAt: usage.bootAt,
    endpoints,
    live,
  };
});
