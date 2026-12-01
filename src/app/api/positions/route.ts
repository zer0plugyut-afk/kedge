import { marketById, type MarketId } from "@/lib/markets";
import { HttpError, route, verifySigned } from "@/server/auth";
import { marketSignals } from "@/server/signals";
import { store } from "@/server/store";
import { num } from "@/server/validate";
import { readAccounts } from "@/server/velocity";

export const dynamic = "force-dynamic";

type Open = { market: MarketId; side: "long" | "short"; leverage: number; margin: number };

/**
 * Paper positions: opened at the live CoinGecko price, margined from real Velocity dUSDT collateral. (Velocity devnet
 * refuses fills while its oracle is stale; see Docs → What's real.)
 */
export const POST = route(async (req: Request) => {
  const body = (await req.json()) as { message?: string; signature?: string };
  if (body.message?.includes("Action: close-position")) {
    const { wallet, payload } = verifySigned<{ id: number }>("close-position", body);
    const p = store.position(Number(payload.id));
    if (!p || p.wallet !== wallet || p.closed_at !== null) throw new HttpError(404, "No such open position");
    const s = (await marketSignals([p.market as MarketId]))[p.market];
    store.closePosition(p.id, s.price, "closed");
    const pnl = p.side === "long" ? p.size * (s.price - p.entry) : p.size * (p.entry - s.price);
    store.log({ wallet, position_id: p.id, kind: "position", action: "closed", title: `Closed ${p.market} ${p.side} at ${s.price.toPrecision(5)} (PnL ${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)})`, data: { price: s.price, pnl } });
    return { closed: p.id, price: s.price, pnl };
  }
  const { wallet, payload } = verifySigned<Open>("open-position", body);
  const m = marketById(payload.market);
  if (!m) throw new HttpError(400, "Unknown market");
  if (payload.side !== "long" && payload.side !== "short") throw new HttpError(400, "Side must be long or short");
  const s = (await marketSignals([m.id]))[m.id];
  const leverage = num(payload.leverage, 1, s.maxLeverage, "Leverage");
  const margin = num(payload.margin, 5, 1000, "Margin");
  const acct = (await readAccounts([wallet])).get(wallet);
  if (!acct?.exists) throw new HttpError(400, "Create your Velocity account first (Set up guard)");
  const free = acct.collateral - store.allocatedMargin(wallet);
  if (margin > free + 1e-6) throw new HttpError(400, `Only ${free.toFixed(2)} dUSDT of your Velocity collateral is free`);
  if (store.openPositions(wallet).length >= 5) throw new HttpError(400, "Up to 5 open positions per wallet");
  const size = (margin * leverage) / s.price;
  const id = store.openPosition({ wallet, market: m.id, side: payload.side, size, entry: s.price, margin, mode: "live" });
  store.log({ wallet, position_id: id, kind: "position", action: "opened", title: `Opened ${m.id} ${payload.side} ${leverage}× at ${s.price.toPrecision(5)} with ${margin} dUSDT`, data: { price: s.price, size, leverage, margin, mmr: s.mmr, marginSource: s.marginSource } });
  return { id, entry: s.price, size };
});
