import { HttpError, route, walletKey } from "@/server/auth";
import { balances } from "@/server/solana";
import { buildDepositTx, readAccounts } from "@/server/velocity";

export const dynamic = "force-dynamic";

/** Unsigned deposit of the wallet's own dUSDT into its Velocity account (mints from the devnet faucet first if short). */
export const POST = route(async (req: Request) => {
  const body = (await req.json().catch(() => ({}))) as { wallet?: string; amount?: number };
  const owner = walletKey(body.wallet);
  const amount = Number(body.amount);
  if (!(amount >= 1 && amount <= 1000)) throw new HttpError(400, "Deposit between 1 and 1,000 dUSDT");
  const acct = (await readAccounts([owner.toBase58()])).get(owner.toBase58());
  if (!acct?.exists) throw new HttpError(404, "Create the Velocity account first");
  const { dusdt } = await balances(owner);
  const tx = await buildDepositTx(owner, amount, dusdt < amount);
  return { tx: Buffer.from(tx.serialize()).toString("base64") };
});
