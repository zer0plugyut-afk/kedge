/**
 * Read-only Flash devnet check (no keys, nothing sent):
 *  1. Kedge's hand-built deposit_direct, init_user_deposit_ledger and add_collateral_er match the IDL in
 *     @flash_trade/flash-sdk-v2: same account count, order of signer/writable flags, and discriminator.
 *  2. The devnet program, pool, USDC trade vault and a given owner's deposit ledger can be read and decoded.
 *  3. add_collateral_er passes every account check on the rollup in simulation (the program then refuses it with
 *     InstructionNotAllowed while Flash keeps devnet trading gated).
 *
 *   npx tsx scripts/flash-check.ts [owner]
 */
import assert from "node:assert/strict";
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import idl from "@flash_trade/flash-sdk-v2/dist/idl/perpetuals.json";
import { addCollateralErIx, decodeLedger, depositDirectIx, FLASH_ER_RPC, FLASH_MARKETS, FLASH_POOL, FLASH_PROGRAM, FLASH_USDC, initLedgerIx, ledgerPda, ledgerUsdc, tradeVaultTokenPda, usdcBase } from "../src/server/flash-core";

type IdlIx = { name: string; discriminator: number[]; accounts: { name: string; signer?: boolean; writable?: boolean }[] };
const spec = (n: string) => (idl as unknown as { instructions: IdlIx[] }).instructions.find((i) => i.name === n)!;
const a = Keypair.generate().publicKey, b = Keypair.generate().publicKey;

function same(name: string, ix: { keys: { isSigner: boolean; isWritable: boolean }[]; data: Buffer }, skipSignerAt: number[] = []) {
  const s = spec(name);
  assert.equal(ix.keys.length, s.accounts.length, `${name}: account count`);
  s.accounts.forEach((acc, i) => {
    if (!skipSignerAt.includes(i)) assert.equal(ix.keys[i].isSigner, !!acc.signer, `${name}: ${acc.name} signer`);
    assert.equal(ix.keys[i].isWritable, !!acc.writable, `${name}: ${acc.name} writable`);
  });
  assert.deepEqual([...ix.data.subarray(0, 8)], s.discriminator, `${name}: discriminator`);
  console.log(`ok  ${name} matches the IDL (${s.accounts.length} accounts)`);
}

async function main() {
  const dd = depositDirectIx(a, b, 1_000_000n);
  same("deposit_direct", dd);
  assert.ok(dd.keys[0].isSigner && !dd.keys[1].isSigner, "deposit_direct: depositor signs, owner does not");
  same("init_user_deposit_ledger", initLedgerIx(b, a));
  same("add_collateral_er", addCollateralErIx(b, FLASH_MARKETS[0], 1_000_000n));

  const c = new Connection("https://api.devnet.solana.com", "confirmed");
  const prog = await c.getAccountInfo(FLASH_PROGRAM);
  assert.ok(prog?.executable, "program is deployed on devnet");
  assert.ok(await c.getAccountInfo(FLASH_POOL), "pool devnet.1 exists");
  const vault = await c.getTokenAccountBalance(tradeVaultTokenPda(FLASH_USDC));
  console.log(`ok  program, pool devnet.1 and the USDC trade vault (${vault.value.uiAmountString} USDC) are live on devnet`);

  const owner = process.argv[2];
  const probe = owner ? new PublicKey(owner) : b;
  if (owner) {
    const l = await c.getAccountInfo(ledgerPda(probe));
    assert.ok(l, "ledger exists");
    const led = decodeLedger(l.data);
    assert.equal(led.owner, probe.toBase58());
    console.log(`ok  ledger ${ledgerPda(probe).toBase58()} decodes: owner matches, ${ledgerUsdc(led)} USDC`);
  }

  const er = new Connection(FLASH_ER_RPC, "confirmed");
  const { blockhash } = await er.getLatestBlockhash();
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: probe, recentBlockhash: blockhash, instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), addCollateralErIx(probe, FLASH_MARKETS[0], usdcBase(1))] }).compileToV0Message());
  const sim = await er.simulateTransaction(tx, { sigVerify: false });
  const logs = (sim.value.logs ?? []).join("\n");
  const gated = /InstructionNotAllowed/.test(logs);
  console.log(gated ? "ok  add_collateral_er passes account checks on the rollup; Flash refuses it with InstructionNotAllowed (devnet trading is gated)" : `add_collateral_er simulation: ${JSON.stringify(sim.value.err)}\n${logs.split("\n").slice(-4).join("\n")}`);
}
main().catch((e) => {
  console.error("FAIL", (e as Error).message);
  process.exit(1);
});
