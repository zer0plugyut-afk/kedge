import "server-only";
import { PublicKey } from "@solana/web3.js";
import { chainById, isLiveSourceChain, liveSourceChains, type SourceChainId } from "@/lib/chains";
import { ASSETS, config } from "./config";
import { evmReserveAddress, evmGasEth, evmUsdcBalance, payEvmDeposit } from "./evm";
import { nearTxUrl, payDeposit, reserveUsdc } from "./near";
import { balances, solTxUrl } from "./solana";
import { store, type Step } from "./store";
import * as tidepool from "./tidepool";
import { delegateDeposit } from "./velocity";
import { shared } from "./global";

/**
 * A top-up, end to end, with a receipt for every hop:
 *   1. Tidepool quote: test USDC on the guard's source chain → Velocity dUSDT on Solana devnet, paid to the keeper.
 *   2. The matching reserve pays the quote's deposit address (NEAR ft_transfer, or an ERC-20 transfer on Sepolia).
 *   3. Tidepool settles; its solver pays dUSDT to the keeper on Solana devnet.
 *   4. The keeper deposits that dUSDT into the user's Velocity account as delegate (deposit-only).
 * Top-ups run one at a time so nonces and the keeper's token balance never race.
 */
const queue = shared("topups", () => ({ chain: Promise.resolve() as Promise<unknown> }));
export const busy = shared("topup-busy", () => ({ now: false }));

export type TopUpResult = { id: number; deposited: number; ok: boolean; sourceChain: SourceChainId; steps: Step[] };

export function runTopUp(owner: string, positionId: number | null, usd: number, onStep?: (steps: Step[]) => void, sourceChain?: SourceChainId): Promise<TopUpResult> {
  const next = queue.chain.then(() => execute(owner, positionId, usd, onStep, sourceChain));
  queue.chain = next.catch(() => undefined);
  return next;
}

function stepsFor(label: string): Step[] {
  return [
    { label: `Quote on Tidepool (NEAR Intents testnet) from ${label}`, state: "wait" },
    { label: `Pay test USDC from the ${label} reserve`, state: "wait" },
    { label: "Tidepool settles on Solana devnet", state: "wait" },
    { label: "Keeper deposits into Velocity as delegate", state: "wait" },
  ];
}

async function execute(owner: string, positionId: number | null, usd: number, onStep?: (steps: Step[]) => void, sourceChain?: SourceChainId): Promise<TopUpResult> {
  busy.now = true;
  const idHint = sourceChain ?? (store.guard(owner).sourceChain as SourceChainId);
  const chain = chainById(isLiveSourceChain(idHint) ? idHint : "near-testnet")!;
  if (!chain.live || !chain.usdc) throw new Error(`${chain.label} is not a live source chain on this deployment`);
  const steps: Step[] = stepsFor(chain.label);
  const id = store.startTopUp(owner, positionId, usd, steps);
  const set = (i: number, patch: Partial<Step>) => {
    steps[i] = { ...steps[i], ...patch };
    store.updateTopUp(id, steps);
    onStep?.(steps);
  };
  let at = 0;
  try {
    const keeper = config.keeper();
    const amountBase = BigInt(Math.round(usd * 10 ** chain.usdc.decimals));
    const evmAddr = evmReserveAddress();
    const refundTo = chain.family === "near" ? config.nearReserve.account() : evmAddr;
    if (!refundTo) throw new Error("No reserve address is configured for this source chain");

    set(0, { state: "now" });
    const q = await tidepool.quote({ originAsset: chain.usdc.assetId, amountBase, recipient: keeper.publicKey.toBase58(), refundTo });
    const out = Number(q.amountOut) / 10 ** ASSETS.solDusdt.decimals;
    set(0, { state: "done", detail: `${usd.toFixed(2)} USDC on ${chain.label} → ${out.toFixed(4)} dUSDT · deposit ${q.depositAddress.slice(0, 6)}…${q.depositAddress.slice(-4)}`, txs: [{ label: "Tidepool swap", url: tidepool.swapExplorerUrl(q.depositAddress), hash: q.depositAddress }] });

    at = 1;
    set(1, { state: "now" });
    const before = (await balances(keeper.publicKey)).dusdt;
    let payHash: string;
    let payUrl: string;
    let payLabel: string;
    if (chain.family === "near") {
      payHash = await payDeposit(q.depositAddress, amountBase);
      payUrl = nearTxUrl(payHash);
      payLabel = "NEAR deposit";
    } else if (chain.family === "evm") {
      payHash = await payEvmDeposit(chain.id, q.depositAddress, amountBase);
      payUrl = chain.explorerTx!(payHash);
      payLabel = `${chain.short} USDC transfer`;
    } else {
      throw new Error(`${chain.label} has no payer on this deployment`);
    }
    void tidepool.submitDeposit(payHash, q.depositAddress);
    set(1, { state: "done", detail: `${usd.toFixed(2)} USDC from the ${chain.label} reserve`, txs: [{ label: payLabel, url: payUrl, hash: payHash }] });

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
    return { id, deposited: amount, ok: true, sourceChain: chain.id, steps };
  } catch (e) {
    set(at, { state: "fail", detail: (e as Error).message.slice(0, 220) });
    store.updateTopUp(id, steps, "failed");
    return { id, deposited: 0, ok: false, sourceChain: chain.id, steps };
  } finally {
    busy.now = false;
  }
}

/** Reserve and keeper balances for the status panel, including every source chain. */
export async function treasury() {
  const keeper = config.keeper().publicKey;
  const evmAddr = evmReserveAddress();
  const near = await reserveUsdc().catch(() => null);
  const evmLive = liveSourceChains().filter((c) => c.family === "evm");
  const evm = await Promise.all(evmLive.map(async (c) => ({ id: c.id, usdc: await evmUsdcBalance(c.id), gas: await evmGasEth(c.id) })));
  const evmMap = new Map(evm.map((x) => [x.id, x]));
  const sources = (await import("@/lib/chains")).SOURCE_CHAINS.map((c) => {
    const row = evmMap.get(c.id);
    return {
      id: c.id,
      label: c.label,
      short: c.short,
      live: c.live,
      note: c.note,
      usdc: c.id === "near-testnet" ? near : row?.usdc ?? null,
      gas: row?.gas ?? null,
      address: c.family === "near" ? config.nearReserve.account() : c.family === "evm" ? evmAddr : null,
    };
  });
  const k = await balances(keeper).catch(() => null);
  return { reserveUsdc: near, reserveAccount: config.nearReserve.account(), evmAddress: evmAddr, sources, keeper: keeper.toBase58(), keeperSol: k?.sol ?? null, keeperDusdt: k?.dusdt ?? null };
}
