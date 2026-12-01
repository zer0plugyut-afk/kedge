"use client";
import { useQuery } from "@tanstack/react-query";
import type { Account, Candle, Event, MarketRow, Status } from "./types";
import type { Scenario } from "./scenarios";

/** Kedge's own API. The browser never calls an RPC, CoinGecko or Tidepool directly. */
export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, { method: init?.method ?? (init?.body ? "POST" : "GET"), headers: init?.body ? { "content-type": "application/json" } : undefined, body: init?.body ? JSON.stringify(init.body) : undefined });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json;
}

export const useStatus = () => useQuery({ queryKey: ["status"], queryFn: () => api<Status>("/api/status"), refetchInterval: 15_000 });
export const useMarkets = () => useQuery({ queryKey: ["markets"], queryFn: () => api<{ markets: MarketRow[] }>("/api/markets"), refetchInterval: 20_000, select: (d) => d.markets });
export const useAccount = (wallet: string | null | undefined) =>
  useQuery({ queryKey: ["account", wallet], queryFn: () => api<Account>(`/api/account/${wallet}`), enabled: !!wallet, refetchInterval: 10_000 });
export const useLog = (wallet: string | null | undefined, limit = 50) =>
  useQuery({ queryKey: ["log", wallet, limit], queryFn: () => api<{ events: Event[] }>(`/api/log/${wallet}?limit=${limit}`), enabled: !!wallet, refetchInterval: 10_000, select: (d) => d.events });
export const useCandles = (market: string, range: "24h" | "30d" | "1y" | "max" = "24h") =>
  useQuery({ queryKey: ["candles", market, range], queryFn: () => api<{ candles: Candle[]; range: string; interval: string; source: string; pool: { name: string; dex: string; address: string } | null }>(`/api/candles?market=${market}&range=${range}`), refetchInterval: range === "24h" ? 60_000 : 300_000 });

export type ReplayFrame = Candle & { health: number; margin: number; action: string };
export type ReplayState = {
  id: string;
  scenario: Scenario;
  status: "loading" | "running" | "topping-up" | "done" | "failed" | "stopped";
  realTopUps: boolean;
  startedAt: number;
  total: number;
  frames: ReplayFrame[];
  position: { side: "long" | "short"; size: number; entry: number; collateral: number; mmr: number };
  liquidationPrice: number | null;
  unguarded: { liquidatedAt: number | null; price: number | null };
  guarded: { liquidatedAt: number | null };
  topUps: { candleTime: number; amount: number; deposited: number; real: boolean; ok: boolean; steps: import("./types").Step[] }[];
  live: import("./types").Step[] | null;
  reasons: string[];
  error: string | null;
  mmrSource: string;
};
export const useReplay = (fast: boolean) =>
  useQuery({ queryKey: ["replay"], queryFn: () => api<{ scenarios: Scenario[]; replay: ReplayState | null; budget: { reserve: number | null; realBudget: number; cooldownLeftMs: number } }>("/api/replay"), refetchInterval: fast ? 900 : 10_000 });

export const useCoinGecko = () => useQuery({ queryKey: ["coingecko"], queryFn: () => api<Record<string, unknown>>("/api/coingecko"), refetchInterval: 20_000 });

export type EvmSource = { chain: string; owner: string; spender: `0x${string}` | null; token: string | null; decimals: number; usdc: number | null; gas: number | null; allowance: number | null; faucet: string };
export const useEvmSource = (chain: string | null | undefined, owner: string | null | undefined) =>
  useQuery({
    queryKey: ["evm-source", chain, owner],
    queryFn: () => api<EvmSource>(`/api/evm/source?chain=${chain}&owner=${owner}`),
    enabled: !!chain && !!owner && owner.startsWith("0x"),
    refetchInterval: 15_000,
  });
