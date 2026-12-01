import { Connection } from "@solana/web3.js";
import { ALL_VERIFIED, FARTCOIN_REPLAY_TOPUPS, PROOF_TXS, type VerifiedTx } from "@/lib/verified";
import { route } from "@/server/auth";
import { config } from "@/server/config";

export const dynamic = "force-dynamic";

type Check = VerifiedTx & { ok: boolean; error?: string; slot?: number; err?: unknown };

async function checkSolana(c: Connection, tx: VerifiedTx): Promise<Check> {
  try {
    const t = await c.getTransaction(tx.hash, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    if (!t) return { ...tx, ok: false, error: "not found on Solana devnet" };
    return { ...tx, ok: true, slot: t.slot, err: t.meta?.err ?? null };
  } catch (e) {
    return { ...tx, ok: false, error: (e as Error).message.slice(0, 200) };
  }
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
    const body = (await res.json().catch(() => null)) as { status?: string } | null;
    return { ...tx, ok: true, error: body?.status ? undefined : undefined };
  } catch (e) {
    return { ...tx, ok: false, error: (e as Error).message.slice(0, 200) };
  }
}

/** Re-checks recorded testnet transactions on chain. Does not send any new transaction. */
export const GET = route(async () => {
  const c = new Connection(config.solanaRpc(), "confirmed");
  const unique = new Map<string, VerifiedTx>();
  for (const t of ALL_VERIFIED) unique.set(`${t.chain}:${t.hash}`, t);
  const items = [...unique.values()];
  const checks: Check[] = [];
  const queue = [...items];
  const worker = async () => {
    while (queue.length) {
      const t = queue.shift()!;
      const r = t.chain === "solana-devnet" ? await checkSolana(c, t) : t.chain === "near-testnet" ? await checkNear(t) : await checkTidepool(t);
      checks.push(r);
      if (t.chain === "solana-devnet") await new Promise((ok) => setTimeout(ok, 250));
      else await new Promise((ok) => setTimeout(ok, 80));
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  const failed = checks.filter((x) => !x.ok);
  return {
    ok: failed.length === 0,
    checked: checks.length,
    passed: checks.length - failed.length,
    failed: failed.length,
    proofs: checks.filter((c) => PROOF_TXS.some((p) => p.hash === c.hash)),
    replayTopUps: FARTCOIN_REPLAY_TOPUPS.map((t) => ({ amount: t.amount, hops: t.hops.map((h) => checks.find((c) => c.hash === h.hash) ?? h) })),
    note: "These are historical testnet transactions, re-read from chain. This endpoint never broadcasts a transaction.",
  };
});
