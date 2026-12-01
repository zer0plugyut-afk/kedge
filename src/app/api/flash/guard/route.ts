import { route, verifySigned } from "@/server/auth";
import { store } from "@/server/store";

export const dynamic = "force-dynamic";

/** Turn the Flash Trade guard on or off for the signing wallet (a signed message, not a transaction). */
export const POST = route(async (req: Request) => {
  const { wallet, payload } = verifySigned<{ enabled?: boolean }>("flash-guard", await req.json());
  const enabled = payload?.enabled === true;
  store.setFlashGuard(wallet, enabled);
  store.log({ wallet, position_id: null, kind: "guard", action: enabled ? "flash-on" : "flash-off", title: enabled ? "Flash guard on: the keeper may fund your Flash ledger within your caps" : "Flash guard off", data: { venue: "flash", enabled } });
  return { enabled };
});
