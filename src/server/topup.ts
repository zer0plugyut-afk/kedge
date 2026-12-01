import "server-only";
import { PublicKey } from "@solana/web3.js";
import { ASSETS, config } from "./config";
import { nearTxUrl, payDeposit, reserveUsdc } from "./near";
import { balances, solTxUrl } from "./solana";
import { store, type Step } from "./store";
import * as tidepool from "./tidepool";
import { delegateDeposit } from "./velocity";
import { shared } from "./global";

/**
 * A top-up, end to end, with a receipt for every hop:
 *   1. Tidepool quote: test USDC on NEAR testnet → Velocity dUSDT on Solana devnet, paid to the keeper.
 *   2. The NEAR reserve pays the quote's deposit address (storage + ft_transfer, one tx).
 *   3. Tidepool settles; its solver pays dUSDT to the keeper on Solana devnet.
 *   4. The keeper deposits that dUSDT into the user's Velocity account as delegate (deposit-only).
 * Top-ups run one at a time so NEAR nonces and the keeper's token balance never race.
 */
const queue = shared("topups", () => ({ chain: Promise.resolve() as Promise<unknown> }));
export const busy = shared("topup-busy", () => ({ now: false }));

const STEPS: Step[] = [
  { label: "Quote on Tidepool (NEAR Intents testnet)", state: "wait" },
  { label: "Pay from the NEAR testnet reserve", state: "wait" },
  { label: "Tidepool settles on Solana devnet", state: "wait" },
  { label: "Keeper deposits into Velocity as delegate", state: "wait" },
];

export type TopUpResult = { id: number; deposited: number; ok: boolean; steps: Step[] };

export function runTopUp(owner: string, positionId: number | null, usd: number, onStep?: (steps: Step[]) => void): Promise<TopUpResult> {
  const next = queue.chain.then(() => execute(owner, positionId, usd, onStep));
  queue.chain = next.catch(() => undefined);
  return next;
}

async function execute(owner: string, positionId: number | null, usd: number, onStep?: (steps: Step[]) => void): Promise<TopUpResult> {
  busy.now = true;
  const steps: Step[] = STEPS.map((s) => ({ ...s }));
  const id = store.startTopUp(owner, positionId, usd, steps);
  const set = (i: number, patch: Partial<Step>) => {
    steps[i] = { ...steps[i], ...patch };
    store.updateTopUp(id, steps);
    onStep?.(steps);
  };
  let at = 0;
  try {
    const keeper = config.keeper();
    const amountBase = BigInt(Math.round(usd * 10 ** ASSETS.nearUsdc.decimals));
    set(0, { state: "now" });
    const q = await tidepool.quote({ originAsset: ASSETS.nearUsdc.assetId, amountBase, recipient: keeper.publicKey.toBase58(), refundTo: config.nearReserve.account() });
    const out = Number(q.amountOut) / 10 ** ASSETS.solDusdt.decimals;
    set(0, { state: "done", detail: `${usd.toFixed(2)} USDC → ${out.toFixed(4)} dUSDT · deposit ${q.depositAddress.slice(0, 6)}…${q.depositAddress.slice(-4)}`, txs: [{ label: "Tidepool swap", url: tidepool.swapExplorerUrl(q.depositAddress), hash: q.depositAddress }] });

    at = 1;
    set(1, { state: "now" });
    const before = (await balances(keeper.publicKey)).dusdt;
    const nearHash = await payDeposit(q.depositAddress, amountBase);
    void tidepool.submitDeposit(nearHash, q.depositAddress);
    set(1, { state: "done", detail: `${usd.toFixed(2)} USDC from ${config.nearReserve.account()}`, txs: [{ label: "NEAR deposit", url: nearTxUrl(nearHash), hash: nearHash }] });

    at = 2;
    set(2, { state: "now", detail: "Waiting for the solver…" });
    const deadline = Date.now() + 5 * 60_000;
    let st = await tidepool.status(q.depositAddress);
    while (!["SUCCESS", "REFUNDED", "FAILED"].includes(st.status)) {
      if (Date.now() > deadline) throw new Error(`Tidepool still ${st.status} after 5 minutes`);
      await new Promise((r) => setTimeout(r, 4000));
      st = await tidepool.status(q.depositAddress);
      set(2, { detail: `Status: ${st.status.toLowerCase().replace(/_/g, " ")}` });
    }
    if (st.status !== "SUCCESS") throw new Error(`Tidepool swap ended ${st.status}`);
    const payout = st.destinationTxs.find((t) => t.url.includes("solana"));
    const settle = st.destinationTxs.find((t) => t.url.includes("nearblocks"));
    const after = (await balances(keeper.publicKey)).dusdt;
    const received = Math.max(0, after - before) || out;
    set(2, { state: "done", detail: `${received.toFixed(4)} dUSDT reached the keeper`, txs: [
      ...(settle ? [{ label: "Intent settled", url: settle.url, hash: settle.hash }] : []),
      ...(payout ? [{ label: "Solana payout", url: payout.url, hash: payout.hash }] : []),
    ] });

    at = 3;
    set(3, { state: "now" });
    const amount = Math.floor(Math.min(received, after) * 1e6) / 1e6;
    const sig = await delegateDeposit(keeper, new PublicKey(owner), amount);
    if (positionId !== null) store.addMargin(positionId, amount);
    set(3, { state: "done", detail: `${amount.toFixed(4)} dUSDT added to the account's collateral`, txs: [{ label: "Velocity deposit", url: solTxUrl(sig), hash: sig }] });
    store.updateTopUp(id, steps, "done");
    return { id, deposited: amount, ok: true, steps };
  } catch (e) {
    set(at, { state: "fail", detail: (e as Error).message.slice(0, 220) });
    store.updateTopUp(id, steps, "failed");
    return { id, deposited: 0, ok: false, steps };
  } finally {
    busy.now = false;
  }
}

/** Reserve and keeper balances for the status panel. */
export async function treasury() {
  const keeper = config.keeper().publicKey;
  const [reserve, k] = await Promise.all([reserveUsdc().catch(() => null), balances(keeper).catch(() => null)]);
  return { reserveUsdc: reserve, reserveAccount: config.nearReserve.account(), keeper: keeper.toBase58(), keeperSol: k?.sol ?? null, keeperDusdt: k?.dusdt ?? null };
}
