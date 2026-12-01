import { HttpError, route, walletKey } from "@/server/auth";
import { config } from "@/server/config";
import { buildDelegateTx, readAccounts } from "@/server/velocity";

export const dynamic = "force-dynamic";

/** Unsigned transaction that sets Kedge's keeper as delegate, or removes it (`revoke: true`). */
export const POST = route(async (req: Request) => {
  const body = (await req.json().catch(() => ({}))) as { wallet?: string; revoke?: boolean };
  const owner = walletKey(body.wallet);
  const acct = (await readAccounts([owner.toBase58()])).get(owner.toBase58());
  if (!acct?.exists) throw new HttpError(404, "Create the Velocity account first");
  const tx = await buildDelegateTx(owner, body.revoke ? null : config.keeper().publicKey);
  return { tx: Buffer.from(tx.serialize()).toString("base64") };
});
