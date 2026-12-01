import { MARKETS } from "@/lib/markets";
import { route } from "@/server/auth";
import { marketSignals } from "@/server/signals";

export const dynamic = "force-dynamic";

/** Every guarded market's CoinGecko signals (cached server-side). */
export const GET = route(async () => {
  const s = await marketSignals();
  return { markets: MARKETS.map((m) => ({ ...m, signals: s[m.id] ?? null })), source: "Data by CoinGecko API" };
});
