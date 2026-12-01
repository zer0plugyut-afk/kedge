import { clientIp, limit, route } from "@/server/auth";
import { config } from "@/server/config";
import { store } from "@/server/store";
import { num } from "@/server/validate";

export const dynamic = "force-dynamic";

/**
 * Shadow price on the public demo account: shift the price the keeper sees (not the market) so anyone can watch the
 * guard react with real testnet top-ups, within the demo guard's caps.
 */
export const POST = route(async (req: Request) => {
  const body = (await req.json().catch(() => ({}))) as { pct?: number };
  limit(`shadow:${clientIp(req)}`, 10, 600_000);
  const pct = num(body.pct ?? 0, -30, 30, "Shadow shift");
  const wallet = config.demo().publicKey.toBase58();
  const g = store.guard(wallet);
  const { saved: _saved, ...guard } = g;
  store.saveGuard(wallet, { ...guard, shadowPct: pct });
  store.log({ wallet, position_id: null, kind: "guard", action: "shadow", title: pct ? `Shadow price set to ${pct > 0 ? "+" : ""}${pct}% on the demo account` : "Shadow price off: back to live CoinGecko prices", data: { shadowPct: pct } });
  return { shadowPct: pct };
});
