import "server-only";
import { PublicKey } from "@solana/web3.js";
import { chainById, isLiveSourceChain, liveSourceChains, type SourceChainId } from "@/lib/chains";
import { ASSETS, config } from "./config";
import { evmAccountState, evmReserveAddress, evmGasEth, evmUsdcBalance, payEvmDeposit, transferFromUser } from "./evm";
import { isLiveEvmSourceChain } from "@/lib/chains";
import { nearTxUrl, payDeposit, reserveUsdc } from "./near";
import { balances, pullFromUserIx, solanaAllowance, solTxUrl } from "./solana";
import { store, type Step } from "./store";
import * as tidepool from "./tidepool";
import { delegateDeposit } from "./velocity";
import { shared } from "./global";

/**
 * A top-up, end to end, with a receipt for every hop:
 *   1. Tidepool quote: test USDC on the guard's source chain → Velocity dUSDT on Solana devnet, paid to the keeper.
 *   2. Pay the quote's deposit address: a capped transferFrom from the user's EVM wallet, or the labelled shared testnet reserve as fallback (NEAR ft_transfer, or an ERC-20 transfer on Sepolia).
 *   3. Tidepool settles; its solver pays dUSDT to the keeper on Solana devnet.
 *   4. The keeper deposits that dUSDT into the user's Velocity account as delegate (deposit-only).
 * Top-ups run one at a time so nonces and the keeper's token balance never race.
 */
const queue = shared("topups", () => ({ chain: Promise.resolve() as Promise<unknown> }));
export const busy = shared("topup-busy", () => ({ now: false }));

export type TopUpResult = { id: number; deposited: number; ok: boolean; sourceChain: SourceChainId; payer: Payer["kind"] | "reserve-fallback" | "solana"; confidential: boolean; steps: Step[] };

/** "Your Solana wallet": the keeper pulls dUSDT through its SPL allowance straight into the user's Velocity deposit. No Tidepool hop. */
async function executeSolana(owner: string, positionId: number | null, usd: number, onStep?: (steps: Step[]) => void): Promise<TopUpResult> {
  busy.now = true;
  const steps: Step[] = [{ label: "Deposit dUSDT from your Solana wallet into Velocity (capped SPL allowance)", state: "now" }];
  const id = store.startTopUp(owner, positionId, usd, steps);
  const base = { id, sourceChain: "solana-devnet" as SourceChainId, payer: "solana" as const, confidential: false };
  try {
    const keeper = config.keeper();
    const user = new PublicKey(owner);
    const { allowance, balance } = await solanaAllowance(user, keeper.publicKey);
    const amount = Math.floor(Math.min(usd, allowance, balance) * 1e6) / 1e6;
    if (amount < usd - 1e-6) throw new Error(`Solana wallet allowance or balance too low: ${Math.min(allowance, balance).toFixed(2)} dUSDT available, ${usd.toFixed(2)} needed`);
    // One transaction: SPL transfer from the user's dUSDT account (keeper is the capped delegate) → keeper, then deposit into the user's Velocity account.
    const sig = await delegateDeposit(keeper, user, amount, [pullFromUserIx(user, keeper.publicKey, amount)]);
    if (positionId !== null) store.addMargin(positionId, amount);
    steps[0] = { ...steps[0], state: "done", detail: `${amount.toFixed(4)} dUSDT moved from your Solana wallet into your Velocity collateral`, txs: [{ label: "Velocity deposit", url: solTxUrl(sig), hash: sig }] };
    store.updateTopUp(id, steps, "done");
    onStep?.(steps);
    return { ...base, deposited: amount, ok: true, steps };
  } catch (e) {
    steps[0] = { ...steps[0], state: "fail", detail: (e as Error).message.slice(0, 220) };
    store.updateTopUp(id, steps, "failed");
    onStep?.(steps);
    return { ...base, deposited: 0, ok: false, steps };
  } finally {
    busy.now = false;
  }
}

export function runTopUp(owner: string, positionId: number | null, usd: number, onStep?: (steps: Step[]) => void, sourceChain?: SourceChainId): Promise<TopUpResult> {
  const next = queue.chain.then(() => (store.guard(owner).fundingSource === "solana" ? executeSolana(owner, positionId, usd, onStep) : execute(owner, positionId, usd, onStep, sourceChain)));
  queue.chain = next.catch(() => undefined);
  return next;
}

export type Payer = { kind: "wallet"; owner: `0x${string}` } | { kind: "reserve"; fallback: boolean };

function stepsFor(label: string, payer: Payer, confidential = false): Step[] {
  const pay =
    payer.kind === "wallet"
      ? `Pull test USDC from your ${label} wallet (capped allowance)`
      : payer.fallback
        ? `Pay test USDC from the ${label} shared testnet reserve (demo/testnet fallback; your allowance or balance was too low)`
        : `Pay test USDC from the ${label} shared testnet reserve`;
  const steps: Step[] = [
    { label: confidential ? `Confidential quote on Tidepool (NEAR Intents testnet) from ${label}` : `Quote on Tidepool (NEAR Intents testnet) from ${label}`, state: "wait" },
    { label, state: "wait" },
    { label: confidential ? "Tidepool settles confidentially on Solana devnet" : "Tidepool settles on Solana devnet", state: "wait" },
    { label: "Keeper deposits into Velocity as delegate", state: "wait" },
  ];
  steps[1] = { ...steps[1], label: pay };
  return steps;
}

/** How much the keeper can pull from this user's approved EVM wallet right now. */
export async function walletPullAvailable(owner: string, amountHint?: number): Promise<number> {
  const g = store.guard(owner);
  if (g.fundingSource !== "wallet" || !g.evmAddress || !isLiveEvmSourceChain(g.sourceChain)) return 0;
  const st = await evmAccountState(g.sourceChain, g.evmAddress);
  if (!st) return 0;
  const dailyLeft = Math.max(0, g.dailyCap - store.spent24h(owner).spent);
  return Math.min(st.allowance, st.usdc, dailyLeft, g.evmAllowanceCap > 0 ? g.evmAllowanceCap : st.allowance);
}

export async function resolvePayer(owner: string, usd: number): Promise<Payer> {
  const g = store.guard(owner);
  if (g.fundingSource === "wallet" && g.evmAddress && isLiveEvmSourceChain(g.sourceChain)) {
    const avail = await walletPullAvailable(owner, usd);
    if (avail + 1e-6 >= usd) return { kind: "wallet", owner: g.evmAddress as `0x${string}` };
    if (g.fallbackToReserve) return { kind: "reserve", fallback: true };
    return { kind: "wallet", owner: g.evmAddress as `0x${string}` }; // execute will fail with a clear allowance/balance error
  }
  return { kind: "reserve", fallback: false };
}

async function execute(owner: string, positionId: number | null, usd: number, onStep?: (steps: Step[]) => void, sourceChain?: SourceChainId): Promise<TopUpResult> {
  busy.now = true;
  const guard = store.guard(owner);
  const idHint = sourceChain ?? (guard.sourceChain as SourceChainId);
  const chain = chainById(isLiveSourceChain(idHint) ? idHint : "near-testnet")!;
  if (!chain.live || !chain.usdc) throw new Error(`${chain.label} is not a live source chain on this deployment`);
  const payer = await resolvePayer(owner, usd);
  const confidential = guard.confidential === true;
  const steps: Step[] = stepsFor(chain.label, payer, confidential);
  const id = store.startTopUp(owner, positionId, usd, steps, confidential);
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
    const refundTo =
      payer.kind === "wallet" ? payer.owner
      : chain.family === "near" ? config.nearReserve.account()
      : evmAddr;
    if (!refundTo) throw new Error("No refund address is configured for this source chain");

    set(0, { state: "now" });
    const q = await tidepool.quote({ originAsset: chain.usdc.assetId, amountBase, recipient: keeper.publicKey.toBase58(), refundTo, confidential });
    // Server-side only: the viewKey unlocks the unredacted status. It never goes into a receipt, log or API response.
    if (q.viewKey) store.saveViewKey(id, q.depositAddress, q.viewKey);
    const viewKey = q.viewKey;
    const out = Number(q.amountOut) / 10 ** ASSETS.solDusdt.decimals;
    set(0, { state: "done", detail: `${usd.toFixed(2)} USDC on ${chain.label} → ${out.toFixed(4)} dUSDT · deposit ${q.depositAddress.slice(0, 6)}…${q.depositAddress.slice(-4)}${confidential ? " · confidential (route sealed)" : ""}`, txs: [{ label: "Tidepool swap", url: tidepool.swapExplorerUrl(q.depositAddress), hash: q.depositAddress }] });

    at = 1;
    set(1, { state: "now" });
    const before = (await balances(keeper.publicKey)).dusdt;
    let payHash: string;
    let payUrl: string;
    let payLabel: string;
    if (payer.kind === "wallet") {
      if (chain.family !== "evm") throw new Error("Own-wallet pulls are EVM-only (Ethereum, Base or Arbitrum Sepolia)");
      payHash = await transferFromUser(chain.id, payer.owner, q.depositAddress, amountBase);
      payUrl = chain.explorerTx!(payHash);
      payLabel = `${chain.short} transferFrom`;
    } else if (chain.family === "near") {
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
    const payDetail =
      payer.kind === "wallet"
        ? confidential
          ? `${usd.toFixed(2)} USDC pulled from your wallet on ${chain.label} (address and tx kept out of this public receipt)`
          : `${usd.toFixed(2)} USDC pulled from ${payer.owner.slice(0, 6)}…${payer.owner.slice(-4)} on ${chain.label}`
        : payer.fallback
          ? `${usd.toFixed(2)} USDC from the ${chain.label} shared testnet reserve (demo/testnet fallback)`
          : `${usd.toFixed(2)} USDC from the ${chain.label} shared testnet reserve`;
    // Confidential + own wallet: the origin tx names the user's EVM wallet, so the public receipt leaves it out.
    set(1, { state: "done", detail: payDetail, txs: confidential && payer.kind === "wallet" ? [] : [{ label: payLabel, url: payUrl, hash: payHash }] });

    at = 2;
    set(2, { state: "now", detail: "Waiting for the solver…" });
    const waitMin = confidential ? 10 : 5;
    const deadline = Date.now() + waitMin * 60_000;
    let st = await tidepool.status(q.depositAddress, viewKey);
    while (!["SUCCESS", "REFUNDED", "FAILED"].includes(st.status)) {
      if (Date.now() > deadline) throw new Error(`Tidepool still ${st.status} after ${waitMin} minutes`);
      await new Promise((r) => setTimeout(r, 4000));
      st = await tidepool.status(q.depositAddress, viewKey);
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
    return { id, deposited: amount, ok: true, sourceChain: chain.id, payer: payer.kind === "wallet" ? "wallet" : payer.fallback ? "reserve-fallback" : "reserve", confidential, steps };
  } catch (e) {
    set(at, { state: "fail", detail: (e as Error).message.slice(0, 220) });
    store.updateTopUp(id, steps, "failed");
    return { id, deposited: 0, ok: false, sourceChain: chain.id, payer: payer.kind === "wallet" ? "wallet" : payer.fallback ? "reserve-fallback" : "reserve", confidential, steps };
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
