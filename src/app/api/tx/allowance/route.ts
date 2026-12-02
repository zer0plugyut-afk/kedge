import { HttpError, route, walletKey } from "@/server/auth";
import { config } from "@/server/config";
import { buildAllowanceTx, solanaAllowance } from "@/server/solana";

export const dynamic = "force-dynamic";

/** Remaining dUSDT allowance the keeper holds on this wallet's token account. */
export const GET = route(async (req: Request) => {
  const owner = walletKey(new URL(req.url).searchParams.get("wallet"));
  return solanaAllowance(owner, config.keeper().publicKey);
});

/** Unsigned SPL Token Approve (capped dUSDT allowance to the keeper) or, with `revoke: true`, an SPL Revoke. */
export const POST = route(async (req: Request) => {
  const body = (await req.json().catch(() => ({}))) as { wallet?: string; cap?: number; revoke?: boolean };
  const owner = walletKey(body.wallet);
  const cap = Number(body.cap);
  if (!body.revoke && !(cap >= 1 && cap <= 1000)) throw new HttpError(400, "Allowance cap between 1 and 1,000 dUSDT");
  const tx = await buildAllowanceTx(owner, config.keeper().publicKey, body.revoke ? null : cap);
  return { tx: Buffer.from(tx.serialize()).toString("base64") };
});
