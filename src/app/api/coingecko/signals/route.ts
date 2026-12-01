import { marketById, MARKETS } from "@/lib/markets";
import { HttpError, route } from "@/server/auth";
import { marketSignals } from "@/server/signals";

export const dynamic = "force-dynamic";

/** Live CoinGecko-driven signals for one market or all of them. */
export const GET = route(async (req: Request) => {
  const id = new URL(req.url).searchParams.get("market");
  if (id) {
    const m = marketById(id);
    if (!m) throw new HttpError(400, "Unknown market");
    const s = (await marketSignals([m.id]))[m.id];
    return { market: m.id, coingeckoId: m.coingeckoId, signals: s };
  }
  const all = await marketSignals();
  return { markets: MARKETS.map((m) => ({ market: m.id, coingeckoId: m.coingeckoId, signals: all[m.id] })) };
});
