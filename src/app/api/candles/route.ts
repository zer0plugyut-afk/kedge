import { marketById } from "@/lib/markets";
import { HttpError, route } from "@/server/auth";
import { coinOhlc, poolCandles, solanaPools } from "@/server/coingecko";

export const dynamic = "force-dynamic";

type Range = "24h" | "30d" | "1y" | "max";

/**
 * Candles for a market.
 * - 24h (default): 5-minute Orca/Meteora/Raydium pool OHLCV (CoinGecko onchain).
 * - 30d / 1y / max: CoinGecko `/coins/{id}/ohlc` (hourly to daily; `max` goes as far as CoinGecko keeps (BTC from 2013, SOL from 2020)).
 */
export const GET = route(async (req: Request) => {
  const sp = new URL(req.url).searchParams;
  const m = marketById(sp.get("market") ?? "");
  if (!m) throw new HttpError(400, "Unknown market");
  const range = (["24h", "30d", "1y", "max"].includes(sp.get("range") ?? "") ? sp.get("range") : "24h") as Range;
  const scale = <T extends { open: number; high: number; low: number; close: number }>(rows: T[]) =>
    rows.map((c) => ({ ...c, open: c.open * m.multiplier, high: c.high * m.multiplier, low: c.low * m.multiplier, close: c.close * m.multiplier }));
  if (range === "24h") {
    const pools = await solanaPools(m.mint);
    const pool = pools[0];
    if (!pool) throw new HttpError(404, "No Solana pool for this market");
    const candles = await poolCandles(pool.address, 5, 288);
    return { market: m.id, range, source: "pool_ohlcv", interval: "5m", pool: { address: pool.address, name: pool.name, dex: pool.dex }, candles: scale(candles) };
  }
  const days = range === "30d" ? "30" : range === "1y" ? "365" : "max";
  const candles = await coinOhlc(m.coingeckoId, days);
  return { market: m.id, range, source: "ohlc", interval: days === "30" ? "4h" : "daily", pool: null, candles: scale(candles) };
});
