import { route, verifySigned } from "@/server/auth";
import { type Guard } from "@/lib/risk/engine";
import { store } from "@/server/store";
import { parseGuard } from "@/server/validate";
import { isMasked, maskEvm } from "@/server/privacy";

export const dynamic = "force-dynamic";

/** Save guard settings. Signed by the wallet (a message, not a transaction). */
export const POST = route(async (req: Request) => {
  const { wallet, payload } = verifySigned<Guard>("save-guard", await req.json());
  // The public view masks the EVM address; a save that sends back the masked form keeps the stored address.
  const prev = store.guard(wallet).evmAddress;
  const raw = isMasked((payload as { evmAddress?: unknown })?.evmAddress) ? { ...payload, evmAddress: prev && maskEvm(prev) === (payload as { evmAddress: string }).evmAddress ? prev : null } : payload;
  const g = parseGuard(raw);
  store.saveGuard(wallet, g);
  store.log({ wallet, position_id: null, kind: "guard", action: "saved", title: g.shadowPct ? `Guard saved (shadow price ${g.shadowPct > 0 ? "+" : ""}${g.shadowPct}%)` : "Guard settings saved", data: { guard: { ...g, evmAddress: g.confidential ? null : maskEvm(g.evmAddress) } } });
  return { guard: { ...g, evmAddress: maskEvm(g.evmAddress) } };
});
