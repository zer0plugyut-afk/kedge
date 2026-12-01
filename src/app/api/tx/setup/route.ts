import { HttpError, route, walletKey } from "@/server/auth";
import { readAccounts, buildSetupTx } from "@/server/velocity";

export const dynamic = "force-dynamic";

/** Unsigned setup transaction (faucet dUSDT → new Velocity account → deposit → Kedge as delegate) for the wallet to sign. */
export const POST = route(async (req: Request) => {
  const body = (await req.json().catch(() => ({}))) as { wallet?: string; deposit?: number };
  const owner = walletKey(body.wallet);
  const deposit = Math.round(Number(body.deposit ?? 500));
  if (!(deposit >= 10 && deposit <= 1000)) throw new HttpError(400, "Deposit between 10 and 1,000 dUSDT");
  const acct = (await readAccounts([owner.toBase58()])).get(owner.toBase58());
  if (acct?.exists) throw new HttpError(409, "This wallet already has a Velocity account");
  const tx = await buildSetupTx(owner, deposit);
  return { tx: Buffer.from(tx.serialize()).toString("base64") };
});
