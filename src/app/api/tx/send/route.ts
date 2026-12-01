import { VersionedTransaction } from "@solana/web3.js";
import { clientIp, HttpError, limit, route, walletKey } from "@/server/auth";
import { connection, solTxUrl } from "@/server/solana";
import { store } from "@/server/store";
import { erTxUrl, relayAddCollateral } from "@/server/flash";

export const dynamic = "force-dynamic";

const TITLES = { setup: "Velocity account created, funded and guarded", delegate: "Kedge keeper set as delegate", revoke: "Delegate removed: Kedge can no longer deposit", deposit: "Deposited dUSDT into Velocity", "flash-add": "Moved USDC from your Flash ledger into your position" } as const;

/** Relays a wallet-signed transaction to Solana devnet, so the browser never needs an RPC URL. */
export const POST = route(async (req: Request) => {
  const body = (await req.json().catch(() => ({}))) as { wallet?: string; tx?: string; kind?: keyof typeof TITLES };
  const owner = walletKey(body.wallet);
  limit(`send:${clientIp(req)}`, 20, 600_000);
  if (!body.kind || !(body.kind in TITLES)) throw new HttpError(400, "Unknown transaction kind");
  let tx: VersionedTransaction;
  try {
    tx = VersionedTransaction.deserialize(Buffer.from(body.tx ?? "", "base64"));
  } catch {
    throw new HttpError(400, "Not a transaction");
  }
  if (!tx.message.staticAccountKeys[0]?.equals(owner)) throw new HttpError(400, "The fee payer must be your wallet");
  if (body.kind === "flash-add") {
    // Flash positions live on its ephemeral rollup, so this one goes there, and only if it is add_collateral_er.
    let s: string;
    try {
      s = await relayAddCollateral(owner.toBase58(), tx);
    } catch (e) {
      const logs = (e as { logs?: string[] }).logs?.slice(-3).join(" ") ?? (e as Error).message;
      throw new HttpError(400, `Flash rejected the transaction: ${logs.slice(0, 240)}`);
    }
    store.log({ wallet: owner.toBase58(), position_id: null, kind: "account", action: body.kind, title: TITLES[body.kind], data: { venue: "flash", txs: [{ label: "Rollup tx", url: erTxUrl(s), hash: s }] } });
    return { sig: s, url: erTxUrl(s) };
  }
  const c = connection();
  let sig: string;
  try {
    sig = await c.sendRawTransaction(tx.serialize(), { maxRetries: 3 });
  } catch (e) {
    const logs = (e as { logs?: string[] }).logs?.slice(-3).join(" ") ?? (e as Error).message;
    throw new HttpError(400, `Solana rejected the transaction: ${logs.slice(0, 240)}`);
  }
  const bh = await c.getLatestBlockhash("confirmed");
  const res = await c.confirmTransaction({ signature: sig, blockhash: tx.message.recentBlockhash, lastValidBlockHeight: bh.lastValidBlockHeight }, "confirmed");
  if (res.value.err) throw new HttpError(400, `Transaction failed on chain: ${JSON.stringify(res.value.err)}`);
  store.log({ wallet: owner.toBase58(), position_id: null, kind: "account", action: body.kind, title: TITLES[body.kind], data: { txs: [{ label: "Solana tx", url: solTxUrl(sig), hash: sig }] } });
  return { sig, url: solTxUrl(sig) };
});
