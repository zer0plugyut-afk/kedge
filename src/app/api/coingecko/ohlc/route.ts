import { marketById } from "@/lib/markets";
import { HttpError, route } from "@/server/auth";
import { coinOhlc, coinCandlesRange } from "@/server/coingecko";

export const dynamic = "force-dynamic";

const DAYS = new Set(["1", "7", "14", "30", "90", "180", "365", "max"]);

/** CoinGecko OHLC for a market. `days=max` goes as far as CoinGecko keeps the series (BTC from 2013, SOL from 2020). Optional from/to (unix sec) uses /ohlc/range. */
export const GET = route(async (req: Request) => {
  const sp = new URL(req.url).searchParams;
  const m = marketById(sp.get("market") ?? "");
  if (!m) throw new HttpError(400, "Unknown market");
  const from = Number(sp.get("from") ?? "");
  const to = Number(sp.get("to") ?? "");
  if (from && to) {
    const interval = to - from > 90 * 86_400 ? "daily" : "hourly";
    const candles = await coinCandlesRange(m.coingeckoId, from, to, interval);
    return { market: m.id, coingeckoId: m.coingeckoId, source: `/coins/${m.coingeckoId}/ohlc/range`, interval, candles: scale(candles, m.multiplier) };
  }
  const days = DAYS.has(sp.get("days") ?? "") ? (sp.get("days") as "1" | "7" | "14" | "30" | "90" | "180" | "365" | "max") : "30";
  const candles = await coinOhlc(m.coingeckoId, days);
  return { market: m.id, coingeckoId: m.coingeckoId, source: `/coins/${m.coingeckoId}/ohlc?days=${days}`, days, candles: scale(candles, m.multiplier) };
});

function scale<T extends { open: number; high: number; low: number; close: number }>(rows: T[], m: number) {
  return rows.map((c) => ({ ...c, open: c.open * m, high: c.high * m, low: c.low * m, close: c.close * m }));
}
