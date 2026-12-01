import "server-only";
import { config } from "./config";
import type { Pool } from "@/lib/risk/engine";
import { shared } from "./global";

/**
 * CoinGecko Pro API client. Every call goes through one cache (TTL per endpoint, in-flight requests shared), so a
 * page full of viewers costs the same credits as one keeper. The browser never talks to CoinGecko directly.
 */
type Entry = { at: number; ttl: number; value: Promise<unknown> };
const cache = shared("cg-cache", () => new Map<string, Entry>());
const counter = shared("cg-calls", () => ({ n: 0 }));
export const coingeckoCalls = () => counter.n;

export class CoinGeckoError extends Error {}

async function get<T>(path: string, ttlMs: number): Promise<T> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as Promise<T>;
  const value = (async () => {
    counter.n++;
    const res = await fetch(`${config.coingeckoBase}${path}`, { headers: { "x-cg-pro-api-key": config.coingeckoKey(), accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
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

/** `/onchain/networks/solana/pools/{pool}/ohlcv/minute`: DEX candles in USD, oldest first. */
export async function poolCandles(pool: string, aggregate: 1 | 5 | 15, limit: number, beforeSec?: number, token: "base" | "quote" = "base"): Promise<Candle[]> {
  const q = `aggregate=${aggregate}&limit=${limit}&currency=usd&token=${token}${beforeSec ? `&before_timestamp=${beforeSec}` : ""}`;
  const raw = await get<{ data: { attributes: { ohlcv_list: number[][] } } }>(`/onchain/networks/solana/pools/${pool}/ohlcv/minute?${q}`, beforeSec ? 86_400_000 : 60_000);
  return raw.data.attributes.ohlcv_list.map(([t, o, h, l, c, v]) => ({ time: t, open: o, high: h, low: l, close: c, volume: v })).sort((a, b) => a.time - b.time);
}

/** `/coins/{id}/ohlc/range` hourly candles for a past window (paid plans). */
export async function coinCandlesRange(id: string, fromSec: number, toSec: number): Promise<Candle[]> {
  const raw = await get<number[][]>(`/coins/${id}/ohlc/range?vs_currency=usd&from=${fromSec}&to=${toSec}&interval=hourly`, 86_400_000);
  return raw.map(([t, o, h, l, c]) => ({ time: Math.floor(t / 1000), open: o, high: h, low: l, close: c }));
}

/** `/coins/{id}/market_chart/range`: hourly prices for 2–90 day windows (backtests). */
export async function priceRange(id: string, fromSec: number, toSec: number): Promise<[number, number][]> {
  const raw = await get<{ prices: [number, number][] }>(`/coins/${id}/market_chart/range?vs_currency=usd&from=${fromSec}&to=${toSec}`, 3_600_000);
  return raw.prices;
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

export type Funding = { symbol: string; ratePct: number; openInterestUsd: number; volume24hUsd: number; last: number; index: number };
/** Phoenix perp tickers from `/derivatives/exchanges/phoenix`: funding (percent per interval), OI and basis. */
export async function phoenixTickers(): Promise<Record<string, Funding>> {
  type T = { base: string; last: number; index: number; funding_rate: number; open_interest_usd: number; converted_volume: { usd: string } };
  const raw = await get<{ tickers: T[] }>(`/derivatives/exchanges/phoenix?include_tickers=unexpired`, 300_000);
  const out: Record<string, Funding> = {};
  for (const t of raw.tickers) out[t.base.toUpperCase()] = { symbol: t.base, ratePct: t.funding_rate, openInterestUsd: t.open_interest_usd, volume24hUsd: Number(t.converted_volume.usd), last: t.last, index: t.index };
  return out;
}
