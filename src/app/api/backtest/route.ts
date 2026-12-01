import { marketById } from "@/lib/markets";
import { HttpError, route } from "@/server/auth";
import { priceRange } from "@/server/coingecko";
import { backtest } from "@/lib/risk/backtest";
import { DEFAULT_GUARD } from "@/lib/risk/engine";
import { marketSignals } from "@/server/signals";
import { num, parseGuard } from "@/server/validate";

export const dynamic = "force-dynamic";

/** Backtest the guard over up to 90 days of hourly CoinGecko prices. */
export const GET = route(async (req: Request) => {
  const sp = new URL(req.url).searchParams;
  const m = marketById(sp.get("market") ?? "");
  if (!m) throw new HttpError(400, "Unknown market");
  const side = sp.get("side") === "short" ? "short" : "long";
  const leverage = num(sp.get("leverage") ?? 5, 1, 50, "Leverage");
  const days = Math.round(num(sp.get("days") ?? 60, 7, 90, "Days"));
  const hold = Math.round(num(sp.get("hold") ?? 72, 6, 336, "Hold hours"));
  const guard = parseGuard({ ...DEFAULT_GUARD, maxTopUp: Number(sp.get("maxTopUp") ?? 25), dailyCap: Number(sp.get("dailyCap") ?? 100), triggerHealth: Number(sp.get("trigger") ?? 30), cooldownMin: 60 });
  const to = Math.floor(Date.now() / 3_600_000) * 3600;
  const [raw, s] = await Promise.all([priceRange(m.coingeckoId, to - days * 86_400, to), marketSignals([m.id])]);
  const prices = raw.map(([t, p]) => [t, p * m.multiplier] as [number, number]);
  const mmr = s[m.id].mmr;
  const r = backtest({ prices, side, leverage, mmr, margin: 100, guard, entryEveryBars: 12, holdBars: hold, delayBars: 1, sigmaWindow: 24 });
  return { market: m.id, side, leverage, days, hold, mmr, marginSource: s[m.id].marginSource, guard, prices, ...r };
});
