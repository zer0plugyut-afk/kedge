import "server-only";
import { config } from "./config";
import { DEFAULT_GUARD } from "@/lib/risk/engine";
import { marketSignals } from "./signals";
import { store } from "./store";
import { readAccounts } from "./velocity";

/**
 * The public demo account (a server-held devnet wallet with a real Velocity account and Kedge as delegate). It always
 * has one live guarded position so anyone can watch the keeper without a wallet.
 */
export async function ensureDemo() {
  const wallet = config.demo().publicKey.toBase58();
  const current = store.guard(wallet);
  if (!current.saved) store.saveGuard(wallet, { ...DEFAULT_GUARD, maxTopUp: 10, dailyCap: 60, cooldownMin: 5, fundingSource: "reserve" });
  else if (current.fundingSource !== "reserve") store.saveGuard(wallet, { ...current, fundingSource: "reserve", evmAddress: null });
  if (store.openPositions(wallet).length) return;
  const acct = (await readAccounts([wallet])).get(wallet);
  if (!acct?.exists) return;
  const s = (await marketSignals(["FARTCOIN"])).FARTCOIN;
  const margin = 60, leverage = 6;
  const id = store.openPosition({ wallet, market: "FARTCOIN", side: "long", size: (margin * leverage) / s.price, entry: s.price, margin, mode: "live" });
  store.log({ wallet, position_id: id, kind: "position", action: "opened", title: `Demo: opened FARTCOIN long ${leverage}× at ${s.price.toPrecision(5)} with ${margin} dUSDT`, data: { price: s.price, leverage, margin, mmr: s.mmr, marginSource: s.marginSource } });
}
