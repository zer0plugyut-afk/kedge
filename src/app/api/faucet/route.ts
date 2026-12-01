import { clientIp, HttpError, limit, route, walletKey } from "@/server/auth";
import { drip, solTxUrl } from "@/server/solana";
import { store } from "@/server/store";

export const dynamic = "force-dynamic";

/** Test tokens: 1,000 Velocity devnet dUSDT, plus devnet SOL up to 0.05 for account rent. Once per wallet per 12 h. */
export const POST = route(async (req: Request) => {
  const body = (await req.json().catch(() => ({}))) as { wallet?: string; sol?: boolean };
  const owner = walletKey(body.wallet);
  limit(`faucet:${clientIp(req)}`, 4, 3_600_000);
  if (store.faucetClaims(owner.toBase58(), 12 * 3_600_000) > 0) throw new HttpError(429, "This wallet already got test tokens in the last 12 hours");
  if (store.faucetTotal(86_400_000) > 300) throw new HttpError(429, "The faucet's daily budget is used up. Try again tomorrow.");
  const r = await drip(owner, body.sol !== false);
  store.recordFaucet(owner.toBase58());
  store.log({ wallet: owner.toBase58(), position_id: null, kind: "faucet", action: "done", title: `Faucet: ${r.dusdt} dUSDT${r.sol ? ` + ${r.sol.toFixed(3)} SOL` : ""}`, data: { txs: [{ label: "Faucet tx", url: solTxUrl(r.sig), hash: r.sig }] } });
  return { ...r, url: solTxUrl(r.sig) };
});
