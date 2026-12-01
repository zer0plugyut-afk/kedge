import { marketById } from "@/lib/markets";
import { HttpError, route } from "@/server/auth";
import { poolCandles, solanaPools } from "@/server/coingecko";

export const dynamic = "force-dynamic";

/** 5-minute candles for a market from its deepest Orca/Meteora/Raydium pool (CoinGecko onchain OHLCV). */
export const GET = route(async (req: Request) => {
  const m = marketById(new URL(req.url).searchParams.get("market") ?? "");
  if (!m) throw new HttpError(400, "Unknown market");
  const pools = await solanaPools(m.mint);
  const pool = pools[0];
  if (!pool) throw new HttpError(404, "No Solana pool for this market");
  const candles = await poolCandles(pool.address, 5, 288);
  return { market: m.id, pool: { address: pool.address, name: pool.name, dex: pool.dex }, multiplier: m.multiplier, candles: candles.map((c) => ({ ...c, open: c.open * m.multiplier, high: c.high * m.multiplier, low: c.low * m.multiplier, close: c.close * m.multiplier })) };
});
