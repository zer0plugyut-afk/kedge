import { Connection } from "@solana/web3.js";
import { ALL_VERIFIED, FARTCOIN_REPLAY_TOPUPS, MULTICHAIN_TOPUPS, PROOF_TXS, type VerifiedTx } from "@/lib/verified";
import { route } from "@/server/auth";
import { config } from "@/server/config";

export const dynamic = "force-dynamic";

type Check = VerifiedTx & { ok: boolean; error?: string; slot?: number; err?: unknown };

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function checkSolana(c: Connection, tx: VerifiedTx): Promise<Check> {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const t = await c.getTransaction(tx.hash, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
      if (!t) return { ...tx, ok: false, error: "not found on Solana devnet" };
      return { ...tx, ok: true, slot: t.slot, err: t.meta?.err ?? null };
    } catch (e) {
      const message = (e as Error).message;
      if (attempt < 4 && /429|Too many requests/i.test(message)) {
        await sleep(800 * (attempt + 1));
        continue;
      }
      return { ...tx, ok: false, error: message.slice(0, 200) };
    }
  }
  return { ...tx, ok: false, error: "Solana RPC retries exhausted" };
}

async function checkNear(tx: VerifiedTx): Promise<Check> {
  try {
    const res = await fetch(config.nearArchivalRpc(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: "kedge", method: "tx", params: { tx_hash: tx.hash, sender_account_id: "kedge-reserve.testnet", wait_until: "FINAL" } }),
      signal: AbortSignal.timeout(12_000),
    });
    const body = (await res.json()) as { result?: { status?: unknown; final_execution_status?: string }; error?: { message?: string } };
    if (body.error) return { ...tx, ok: false, error: body.error.message ?? "NEAR rpc error" };
    if (!body.result) return { ...tx, ok: false, error: "not found on NEAR testnet" };
    return { ...tx, ok: true };
  } catch (e) {
    return { ...tx, ok: false, error: (e as Error).message.slice(0, 200) };
  }
}

async function checkTidepool(tx: VerifiedTx): Promise<Check> {
  try {
    const res = await fetch(tx.url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return { ...tx, ok: false, error: `Tidepool status ${res.status}` };
    await res.json().catch(() => null);
    return { ...tx, ok: true };
  } catch (e) {
    return { ...tx, ok: false, error: (e as Error).message.slice(0, 200) };
  }
}

const EVM_RPC: Record<string, string> = {
  "base-sepolia": process.env.BASE_SEPOLIA_RPC_URL?.trim() || "https://base-sepolia-rpc.publicnode.com",
  "arb-sepolia": process.env.ARB_SEPOLIA_RPC_URL?.trim() || "https://sepolia-rollup.arbitrum.io/rpc",
  "eth-sepolia": process.env.ETH_SEPOLIA_RPC_URL?.trim() || "https://ethereum-sepolia-rpc.publicnode.com",
};

async function checkEvm(tx: VerifiedTx): Promise<Check> {
  const rpc = EVM_RPC[tx.chain];
  if (!rpc) return { ...tx, ok: false, error: `no rpc for ${tx.chain}` };
  try {
    const res = await fetch(rpc, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "kedge-verify/1.0" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getTransactionReceipt", params: [tx.hash] }),
      signal: AbortSignal.timeout(12_000),
    });
    const body = (await res.json()) as { result?: { status?: string; blockNumber?: string }; error?: { message?: string } };
    if (body.error) return { ...tx, ok: false, error: body.error.message ?? "rpc error" };
    if (!body.result) return { ...tx, ok: false, error: `not found on ${tx.chain}` };
    if (body.result.status && body.result.status !== "0x1") return { ...tx, ok: false, error: `receipt status ${body.result.status}` };
    return { ...tx, ok: true };
  } catch (e) {
    return { ...tx, ok: false, error: (e as Error).message.slice(0, 200) };
  }
}

async function pool<T, R>(items: T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  const queue = [...items];
  const worker = async () => {
    while (queue.length) {
      const item = queue.shift()!;
      out.push(await fn(item));
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) || 1 }, () => worker()));
  return out;
}

/** Re-checks recorded testnet transactions on chain. Does not send any new transaction. */
export const GET = route(async () => {
  const c = new Connection(config.solanaRpc(), "confirmed");
  const unique = new Map<string, VerifiedTx>();
  for (const t of ALL_VERIFIED) unique.set(`${t.chain}:${t.hash}`, t);
  const items = [...unique.values()];
  const solana = items.filter((t) => t.chain === "solana-devnet");
  const other = items.filter((t) => t.chain !== "solana-devnet");

  const otherChecks = pool(other, 3, async (t) => {
    const r = t.chain === "near-testnet" ? await checkNear(t) : t.chain === "tidepool" ? await checkTidepool(t) : await checkEvm(t);
    await sleep(80);
    return r;
  });

  // Public Solana devnet RPC rate-limits getTransaction; do these one at a time and retry 429s.
  const solanaChecks: Check[] = [];
  for (const t of solana) {
    solanaChecks.push(await checkSolana(c, t));
    await sleep(350);
  }

  const checks = [...(await otherChecks), ...solanaChecks];
  const failed = checks.filter((x) => !x.ok);
  return {
    ok: failed.length === 0,
    checked: checks.length,
    passed: checks.length - failed.length,
    failed: failed.length,
    proofs: checks.filter((c) => PROOF_TXS.some((p) => p.hash === c.hash)),
    replayTopUps: FARTCOIN_REPLAY_TOPUPS.map((t) => ({ amount: t.amount, hops: t.hops.map((h) => checks.find((c) => c.hash === h.hash) ?? h) })),
    evmTopUps: MULTICHAIN_TOPUPS.map((t) => ({ amount: t.amount, sourceChain: t.sourceChain, hops: t.hops.map((h) => checks.find((c) => c.hash === h.hash) ?? h) })),
    note: "These are historical testnet transactions, re-read from chain. This endpoint never broadcasts a transaction.",
  };
});
