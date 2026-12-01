import { marketById } from "@/lib/markets";
import { HttpError, route } from "@/server/auth";
import { poolTrades, solanaPools, tradeFlow } from "@/server/coingecko";

export const dynamic = "force-dynamic";

/** Recent GeckoTerminal trades on the market's lead Orca/Meteora/Raydium pool, plus the 15-minute net flow. */
export const GET = route(async (req: Request) => {
  const m = marketById(new URL(req.url).searchParams.get("market") ?? "");
  if (!m) throw new HttpError(400, "Unknown market");
  const pools = await solanaPools(m.mint);
  const pool = pools[0];
  if (!pool) throw new HttpError(404, "No Solana pool for this market");
  const trades = await poolTrades(pool.address);
  return { market: m.id, pool: { address: pool.address, name: pool.name, dex: pool.dex, reserveUsd: pool.reserveUsd }, flow: tradeFlow(pool.address, trades), trades: trades.slice(0, 50) };
});
