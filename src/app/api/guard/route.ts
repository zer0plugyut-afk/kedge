import { route, verifySigned } from "@/server/auth";
import { type Guard } from "@/lib/risk/engine";
import { store } from "@/server/store";
import { parseGuard } from "@/server/validate";

export const dynamic = "force-dynamic";

/** Save guard settings. Signed by the wallet (a message, not a transaction). */
export const POST = route(async (req: Request) => {
  const { wallet, payload } = verifySigned<Guard>("save-guard", await req.json());
  const g = parseGuard(payload);
  store.saveGuard(wallet, g);
  store.log({ wallet, position_id: null, kind: "guard", action: "saved", title: g.shadowPct ? `Guard saved (shadow price ${g.shadowPct > 0 ? "+" : ""}${g.shadowPct}%)` : "Guard settings saved", data: { guard: g.confidential ? { ...g, evmAddress: null } : g } });
  return { guard: g };
});
