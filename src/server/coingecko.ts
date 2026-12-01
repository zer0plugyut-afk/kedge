import "server-only";
import { config } from "./config";
import type { Pool } from "@/lib/risk/engine";
import { shared } from "./global";

/**
 * CoinGecko Pro API client. Every call goes through one cache (TTL per endpoint, in-flight requests shared), so a
 * page full of viewers costs the same credits as one keeper. The browser never talks to CoinGecko directly.
 * Auth: `x-cg-pro-api-key` against `https://pro-api.coingecko.com/api/v3` (Analyst / Pro). The key is never returned.
 */
type Entry = { at: number; ttl: number; value: Promise<unknown> };
export type CgStat = { family: string; originCalls: number; cacheHits: number; lastAt: number; lastMs: number; lastOk: boolean; lastStatus: number; lastPath: string; ttlMs: number };
const cache = shared("cg-cache", () => new Map<string, Entry>());
const counter = shared("cg-calls", () => ({ origin: 0, hits: 0 }));
const stats = shared("cg-stats", () => new Map<string, CgStat>());
const boot = shared("boot", () => ({ at: Date.now() }));

export const coingeckoCalls = () => counter.origin;
export const coingeckoUsage = () => ({
  bootAt: boot.at,
  originCalls: counter.origin,
  cacheHits: counter.hits,
  endpoints: [...stats.values()].sort((a, b) => b.originCalls - a.originCalls),
});
export class CoinGeckoError extends Error {}

function family(path: string): string {
  if (path.startsWith("/simple/price")) return "simple_price";
  if (path.includes("/market_chart/range")) return "market_chart_range";
  if (path.includes("/market_chart")) return "market_chart";
  if (path.includes("/ohlc/range")) return "ohlc_range";
  if (path.includes("/ohlc")) return "ohlc";
  if (path.includes("/ohlcv/")) return "pool_ohlcv";
  if (path.includes("/trades")) return "pool_trades";
  if (path.includes("/tokens/") && path.includes("/pools")) return "token_pools";
  if (path.startsWith("/derivatives/exchanges/")) return "derivatives_exchange";
  return path.split("?")[0] ?? path;
}

async function get<T>(path: string, ttlMs: number): Promise<T> {
  const hit = cache.get(path);
  const fam = family(path);
  const st = stats.get(fam) ?? { family: fam, originCalls: 0, cacheHits: 0, lastAt: 0, lastMs: 0, lastOk: true, lastStatus: 0, lastPath: path.split("?")[0] ?? path, ttlMs };
  if (hit && Date.now() - hit.at < hit.ttl) {
    counter.hits++;
    st.cacheHits++;
    stats.set(fam, st);
    return hit.value as Promise<T>;
  }
  const started = Date.now();
  const value = (async () => {
    counter.origin++;
    st.originCalls++;
    st.lastPath = path.split("?")[0] ?? path;
    st.ttlMs = ttlMs;
    const res = await fetch(`${config.coingeckoBase}${path}`, { headers: { "x-cg-pro-api-key": config.coingeckoKey(), accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
    st.lastAt = Date.now();
    st.lastMs = Date.now() - started;
    st.lastStatus = res.status;
    st.lastOk = res.ok;
    stats.set(fam, st);
    if (!res.ok) throw new CoinGeckoError(`CoinGecko ${res.status} on ${path.split("?")[0]}`);
    return (await res.json()) as T;
  })();
  cache.set(path, { at: Date.now(), ttl: ttlMs, value });
  value.catch(() => cache.delete(path));
  if (cache.size > 2000) for (const [k, e] of cache) if (Date.now() - e.at > e.ttl) cache.delete(k);
  return value;
}

export type Spot = { usd: number; change24h: number; updatedAt: number };
/** `/simple/price` for many coins in one call. */
export async function prices(ids: string[]): Promise<Record<string, Spot>> {
  const key = [...new Set(ids)].sort().join(",");
  const raw = await get<Record<string, { usd: number; usd_24h_change?: number; last_updated_at?: number }>>(`/simple/price?ids=${key}&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true&precision=full`, 10_000);
  const out: Record<string, Spot> = {};
  for (const [id, v] of Object.entries(raw)) out[id] = { usd: v.usd, change24h: v.usd_24h_change ?? 0, updatedAt: (v.last_updated_at ?? 0) * 1000 };
  return out;
}

/** `/coins/{id}/market_chart?days=1`: about 288 five-minute prices, used for realized volatility. */
export async function recentPrices(id: string): Promise<[number, number][]> {
  const raw = await get<{ prices: [number, number][] }>(`/coins/${id}/market_chart?vs_currency=usd&days=1`, 120_000);
  return raw.prices;
}

export type Candle = { time: number; open: number; high: number; low: number; close: number; volume?: number };

function asSec(t: number): number {
  return t > 10_000_000_000 ? Math.floor(t / 1000) : Math.floor(t);
}

/** `/onchain/networks/solana/pools/{pool}/ohlcv/minute`: DEX candles in USD, oldest first. */
export async function poolCandles(pool: string, aggregate: 1 | 5 | 15, limit: number, beforeSec?: number, token: "base" | "quote" = "base"): Promise<Candle[]> {
  const q = `aggregate=${aggregate}&limit=${limit}&currency=usd&token=${token}${beforeSec ? `&before_timestamp=${beforeSec}` : ""}`;
  const raw = await get<{ data: { attributes: { ohlcv_list: number[][] } } }>(`/onchain/networks/solana/pools/${pool}/ohlcv/minute?${q}`, beforeSec ? 86_400_000 : 60_000);
  return raw.data.attributes.ohlcv_list.map(([t, o, h, l, c, v]) => ({ time: asSec(t), open: o, high: h, low: l, close: c, volume: v })).sort((a, b) => a.time - b.time);
}

/** `/coins/{id}/ohlc` — 30-min to daily candles depending on `days` (1, 7, 14, 30, 90, 180, 365, max). History for majors goes back to 2018 and earlier. */
export async function coinOhlc(id: string, days: "1" | "7" | "14" | "30" | "90" | "180" | "365" | "max"): Promise<Candle[]> {
  const raw = await get<number[][]>(`/coins/${id}/ohlc?vs_currency=usd&days=${days}`, days === "1" ? 120_000 : 3_600_000);
  return raw.map(([t, o, h, l, c]) => ({ time: asSec(t), open: o, high: h, low: l, close: c })).sort((a, b) => a.time - b.time);
}

/** `/coins/{id}/ohlc/range` hourly or daily candles for a past window (paid / Analyst plans). */
export async function coinCandlesRange(id: string, fromSec: number, toSec: number, interval: "hourly" | "daily" = "hourly"): Promise<Candle[]> {
  const raw = await get<number[][]>(`/coins/${id}/ohlc/range?vs_currency=usd&from=${fromSec}&to=${toSec}&interval=${interval}`, 86_400_000);
  return raw.map(([t, o, h, l, c]) => ({ time: asSec(t), open: o, high: h, low: l, close: c })).sort((a, b) => a.time - b.time);
}

/**
 * `/coins/{id}/market_chart/range`: close prices. CoinGecko auto-picks resolution: 5-min under 1 day, hourly for
 * 2–90 days, daily above 90 days (so a window back to 2018 is daily). Used for backtests.
 */
export async function priceRange(id: string, fromSec: number, toSec: number): Promise<[number, number][]> {
  const raw = await get<{ prices: [number, number][] }>(`/coins/${id}/market_chart/range?vs_currency=usd&from=${fromSec}&to=${toSec}`, 3_600_000);
  return raw.prices.map(([t, p]) => [t > 10_000_000_000 ? t : t * 1000, p] as [number, number]);
}

const DEXES = /^(orca|meteora|raydium)/;
type PoolRow = {
  id: string;
  attributes: { name: string; address: string; reserve_in_usd: string; volume_usd: { h24: string }; price_change_percentage: { h1: string }; base_token_price_usd: string };
  relationships: { dex: { data: { id: string } }; base_token: { data: { id: string } } };
};

/**
 * Top Solana pools for a token on Orca, Meteora and Raydium (`/onchain/networks/solana/tokens/{mint}/pools`). Only
 * pools where the token is the base asset and that actually trade are kept, which drops spoofed pools that pair a fake
 * token against SOL with billions of "reserve".
 */
export async function solanaPools(mint: string): Promise<(Pool & { priceUsd: number })[]> {
  const raw = await get<{ data: PoolRow[] }>(`/onchain/networks/solana/tokens/${mint}/pools?page=1&sort=h24_volume_usd_liquidity_desc`, 300_000);
  return raw.data
    .filter((p) => DEXES.test(p.relationships.dex.data.id) && p.relationships.base_token.data.id === `solana_${mint}`)
    .map((p) => ({
      dex: p.relationships.dex.data.id,
      name: p.attributes.name,
      address: p.attributes.address,
      reserveUsd: Number(p.attributes.reserve_in_usd),
      volume24hUsd: Number(p.attributes.volume_usd.h24),
      change1hPct: Number(p.attributes.price_change_percentage.h1),
      priceUsd: Number(p.attributes.base_token_price_usd),
    }))
    .filter((p) => p.reserveUsd > 1_000 && p.volume24hUsd >= p.reserveUsd * 0.001)
    .slice(0, 6);
}

export type PoolTrade = { at: number; kind: "buy" | "sell"; usd: number; tx: string };
export type TradeFlow = { pool: string; trades: number; windowMin: number; buyUsd: number; sellUsd: number; netUsd: number; largestUsd: number; lastAt: number | null };

/** `/onchain/networks/solana/pools/{pool}/trades` — recent GeckoTerminal trades, used as a live flow signal. */
export async function poolTrades(pool: string): Promise<PoolTrade[]> {
  const raw = await get<{ data: { attributes: { block_timestamp: string; kind: string; volume_in_usd: string; tx_hash: string } }[] }>(`/onchain/networks/solana/pools/${pool}/trades?trade_volume_in_usd_greater_than=1`, 30_000);
  return (raw.data ?? []).map((r) => ({
    at: Date.parse(r.attributes.block_timestamp),
    kind: (r.attributes.kind === "sell" ? "sell" : "buy") as "buy" | "sell",
    usd: Number(r.attributes.volume_in_usd),
    tx: r.attributes.tx_hash,
  })).filter((t) => Number.isFinite(t.at) && t.usd > 0);
}

/** Net USD flow over the last `windowMin` minutes (buys minus sells). Negative means the pool was net sold. */
export function tradeFlow(pool: string, trades: PoolTrade[], windowMin = 15): TradeFlow {
  const cutoff = Date.now() - windowMin * 60_000;
  const recent = trades.filter((t) => t.at >= cutoff);
  const buyUsd = recent.filter((t) => t.kind === "buy").reduce((s, t) => s + t.usd, 0);
  const sellUsd = recent.filter((t) => t.kind === "sell").reduce((s, t) => s + t.usd, 0);
  const largestUsd = recent.reduce((m, t) => Math.max(m, t.usd), 0);
  return { pool, trades: recent.length, windowMin, buyUsd, sellUsd, netUsd: buyUsd - sellUsd, largestUsd, lastAt: recent[0]?.at ?? trades[0]?.at ?? null };
}

export type Funding = { symbol: string; ratePct: number; openInterestUsd: number; volume24hUsd: number; last: number; index: number };
/** Phoenix perp tickers from `/derivatives/exchanges/phoenix`: funding (percent per interval), OI and basis. */
export async function phoenixTickers(): Promise<Record<string, Funding>> {
  type T = { base: string; last: number; index: number; funding_rate: number; open_interest_usd: number; converted_volume: { usd: string } };
  const raw = await get<{ tickers: T[] }>(`/derivatives/exchanges/phoenix?include_tickers=unexpired`, 300_000);
  const out: Record<string, Funding> = {};
  for (const t of raw.tickers) out[t.base.toUpperCase()] = { symbol: t.base, ratePct: t.funding_rate, openInterestUsd: t.open_interest_usd, volume24hUsd: Number(t.converted_volume.usd), last: t.last, index: t.index };
  return out;
}

/** A one-call ping used by /api/health: live SOL price, no market scan. */
export async function pingPrice(): Promise<{ sol: number; updatedAt: number }> {
  const p = await prices(["solana"]);
  return { sol: p.solana?.usd ?? 0, updatedAt: p.solana?.updatedAt ?? 0 };
}
