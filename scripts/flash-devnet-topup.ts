/**
 * One real Flash devnet top-up, the same path the keeper takes: the keeper wallet mints Flash devnet USDC from the
 * public faucet if it is short, creates the owner's deposit ledger if missing (payer-only), then calls deposit_direct
 * as depositor. The owner never signs. Devnet only; simulates unless SEND=1.
 *
 *   KEEPER_SECRET_KEY=… [SEND=1] npx tsx scripts/flash-devnet-topup.ts <owner> [amountUsdc]
 */
import { Connection, Keypair, PublicKey, TransactionMessage, VersionedTransaction, ComputeBudgetProgram } from "@solana/web3.js";
import bs58 from "bs58";
import { decodeLedger, depositDirectIx, faucetUsdcIx, initLedgerIx, ledgerPda, ledgerUsdc, usdcAta, usdcBase } from "../src/server/flash-core";

const rpc = process.env.SOLANA_RPC_URL?.trim() || "https://api.devnet.solana.com";
if (!/devnet/.test(rpc)) throw new Error("Devnet only");
const raw = process.env.KEEPER_SECRET_KEY?.trim();
if (!raw) throw new Error("KEEPER_SECRET_KEY is not set");
const keeper = Keypair.fromSecretKey(raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw) as number[]) : bs58.decode(raw));
const demoRaw = process.env.DEMO_SECRET_KEY?.trim();
const ownerArg = process.argv[2] === "demo" && demoRaw ? Keypair.fromSecretKey(demoRaw.startsWith("[") ? Uint8Array.from(JSON.parse(demoRaw) as number[]) : bs58.decode(demoRaw)).publicKey.toBase58() : process.argv[2];
const owner = new PublicKey(ownerArg ?? "");
const amount = Number(process.argv[3] ?? 5);
const c = new Connection(rpc, "confirmed");

const usdcBal = async (o: PublicKey) => Number((await c.getTokenAccountBalance(usdcAta(o)).catch(() => null))?.value.uiAmount ?? 0);
const ledger = async () => {
  const a = await c.getAccountInfo(ledgerPda(owner));
  return a ? { owner: a.owner.toBase58(), usdc: a.owner.equals(new PublicKey("FTPP4jEWW1n8s2FEccwVfS9KCPjpndaswg7Nkkuz4ER4")) ? ledgerUsdc(decodeLedger(a.data)) : null } : null;
};

async function main() {
  console.log("keeper", keeper.publicKey.toBase58(), "owner", owner.toBase58(), "amount", amount, "USDC");
  const before = await ledger();
  const kb = await usdcBal(keeper.publicKey);
  console.log("ledger before", before, "keeper USDC", kb);
  const ixs = [ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 })];
  if (kb < amount) ixs.push(faucetUsdcIx(keeper.publicKey, keeper.publicKey, usdcBase(100)));
  if (!before) ixs.push(initLedgerIx(owner, keeper.publicKey));
  ixs.push(depositDirectIx(keeper.publicKey, owner, usdcBase(amount)));
  const { blockhash } = await c.getLatestBlockhash();
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: keeper.publicKey, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
  tx.sign([keeper]);
  const sim = await c.simulateTransaction(tx, { sigVerify: false });
  console.log("simulate", sim.value.err ?? "ok", (sim.value.logs ?? []).filter((l) => /Instruction:|error|Error|failed/.test(l)));
  if (sim.value.err || process.env.SEND !== "1") return;
  const sig = await c.sendRawTransaction(tx.serialize());
  await c.confirmTransaction(sig, "confirmed");
  console.log("tx", sig, `https://explorer.solana.com/tx/${sig}?cluster=devnet`);
  console.log("ledger after", await ledger(), "keeper USDC", await usdcBal(keeper.publicKey));
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
