import { HttpError, route, walletKey } from "@/server/auth";
import { buildAddCollateralTx, flashAccount } from "@/server/flash";

export const dynamic = "force-dynamic";

/** Unsigned add_collateral_er: moves USDC from the wallet's own Flash ledger into one of its positions. The owner signs. */
export const POST = route(async (req: Request) => {
  const body = (await req.json().catch(() => ({}))) as { wallet?: string; market?: string; amount?: number };
  const owner = walletKey(body.wallet).toBase58();
  const amount = Number(body.amount);
  const view = await flashAccount(owner, true);
  if (!view.positions.some((p) => p.market === body.market)) throw new HttpError(404, "No open Flash position in that market");
  if (!(amount >= 0.01 && amount <= view.ledger.usdc + 1e-9)) throw new HttpError(400, `Add between 0.01 and ${view.ledger.usdc.toFixed(2)} USDC (what is in your ledger)`);
  const tx = await buildAddCollateralTx(owner, String(body.market), amount);
  return { tx: Buffer.from(tx.serialize()).toString("base64") };
});
