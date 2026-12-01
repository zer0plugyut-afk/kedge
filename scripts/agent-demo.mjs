#!/usr/bin/env node
/**
 * Kedge as an agent, end to end, against a running Kedge (default http://localhost:3000):
 *   1. make (or load) a throwaway devnet wallet        4. sign + save guard settings (a message, not a tx)
 *   2. claim test SOL + dUSDT from the faucet           5. open a paper long (signed message)
 *   3. build, sign and relay the one-tx setup           6. read the account and the decision log
 * Usage: KEDGE_URL=https://… node scripts/agent-demo.mjs   (wallet saved to ./agent-wallet.json, never printed)
 */
import { Keypair, VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import nacl from "tweetnacl";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const BASE = (process.env.KEDGE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const FILE = process.env.KEDGE_WALLET_FILE ?? "agent-wallet.json";

async function api(path, body) {
  const res = await fetch(BASE + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${json.error ?? res.status}`);
  return json;
}
// Must match src/lib/sign.ts exactly.
const VERBS = { "save-guard": "save your guard settings", "open-position": "open a paper position", "close-position": "close a paper position" };
function signed(kp, action, payload) {
  const wallet = kp.publicKey.toBase58();
  const message = [`Kedge (Solana devnet) asks you to sign this to ${VERBS[action]}.`, "It moves no funds and costs nothing.", "", `Action: ${action}`, `Wallet: ${wallet}`, `Payload: ${JSON.stringify(payload)}`, `Nonce: ${randomBytes(16).toString("hex")}`, `Issued: ${new Date().toISOString()}`].join("\n");
  return { message, signature: bs58.encode(nacl.sign.detached(new TextEncoder().encode(message), kp.secretKey)) };
}

const kp = existsSync(FILE) ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(FILE, "utf8")))) : Keypair.generate();
if (!existsSync(FILE)) writeFileSync(FILE, JSON.stringify([...kp.secretKey]), { mode: 0o600 });
const wallet = kp.publicKey.toBase58();
console.log("wallet", wallet);

let acct = await api(`/api/account/${wallet}`);
if (!acct.velocity.exists) {
  const f = await api("/api/faucet", { wallet, sol: true }).catch((e) => ({ error: e.message }));
  console.log("faucet", f.url ?? f.error);
  const { tx } = await api("/api/tx/setup", { wallet, deposit: 200 });
  const t = VersionedTransaction.deserialize(Buffer.from(tx, "base64"));
  t.sign([kp]);
  const sent = await api("/api/tx/send", { wallet, kind: "setup", tx: Buffer.from(t.serialize()).toString("base64") });
  console.log("setup", sent.url);
}
const guard = { enabled: true, warnHealth: 50, triggerHealth: 30, maxLiqProbability: 0.15, horizonMin: 60, targetHealth: 55, maxTopUp: 10, dailyCap: 30, cooldownMin: 10, sourceChain: "near-testnet", fundingSource: "reserve", fallbackToReserve: true, evmAddress: null, evmAllowanceCap: 50, shadowPct: 0 };
console.log("guard", (await api("/api/guard", signed(kp, "save-guard", guard))).guard ? "saved" : "?");
acct = await api(`/api/account/${wallet}`);
if (!acct.positions.some((p) => p.closed_at === null)) {
  const p = await api("/api/positions", signed(kp, "open-position", { market: "FARTCOIN", side: "long", leverage: 3, margin: 50 }));
  console.log("opened position", p.id, "entry", p.entry);
}
acct = await api(`/api/account/${wallet}`);
console.log("collateral", acct.velocity.collateral, "delegate ok", acct.delegateOk);
for (const p of acct.positions.filter((p) => p.closed_at === null)) console.log("position", p.market, p.side, `${((p.size * p.entry) / p.margin).toFixed(1)}x`, "decision", p.live?.decision.action, "health", p.live?.assessment.health.toFixed(1));
const log = await api(`/api/log/${wallet}?limit=5`);
for (const e of log.events ?? []) console.log("log", new Date(e.at).toLocaleString(), e.title);
