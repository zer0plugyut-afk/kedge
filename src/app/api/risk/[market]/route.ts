import { marketById } from "@/lib/markets";
import { decide, DEFAULT_GUARD, type Position } from "@/lib/risk/engine";
import { HttpError, route } from "@/server/auth";
import { funding, marketSignals } from "@/server/signals";

export const dynamic = "force-dynamic";

/**
 * Live risk snapshot for a market: CoinGecko signals plus the decision the keeper would make on a standard
 * paper position (long, 5×, 100 dUSDT margin, default guard). Query: side, leverage, margin.
 */
export const GET = route(async (req: Request, ctx: { params: Promise<{ market: string }> }) => {
  const { market } = await ctx.params;
  const m = marketById(market);
  if (!m) throw new HttpError(404, "Unknown market");
  const sp = new URL(req.url).searchParams;
  const side = sp.get("side") === "short" ? "short" : "long";
  const leverage = Math.min(m.id === "ORE" ? 3 : 10, Math.max(1, Number(sp.get("leverage") ?? 5)));
  const margin = Math.min(1000, Math.max(10, Number(sp.get("margin") ?? 100)));
  const s = (await marketSignals([m.id]))[m.id];
  if (!s?.price) throw new HttpError(502, "CoinGecko price unavailable");
  const size = (margin * leverage) / s.price;
  const pos: Position = { side, size, entry: s.price, collateral: margin, mmr: s.mmr };
  const fundingPerDay = funding(side, size * s.price, s);
  const d = decide(pos, { price: s.price, sigma: s.sigma, liquidity: s.liquidity, fundingPerDay }, DEFAULT_GUARD, {
    spent24h: 0, lastTopUpAt: null, now: Date.now(), reserve: Infinity, inFlight: false,
  });
  return {
    market: m.id,
    coingeckoId: m.coingeckoId,
    position: { side, leverage, margin, size, entry: s.price, mmr: s.mmr, marginSource: s.marginSource },
    signals: s,
    decision: d,
    note: "Example position at the live CoinGecko price, default guard, no caps spent. Not a live account.",
  };
});
