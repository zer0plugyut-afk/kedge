import "server-only";
import { ComputeBudgetProgram, Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { createApproveCheckedInstruction, createAssociatedTokenAccountIdempotentInstruction, createRevokeInstruction, createTransferCheckedInstruction, getAccount, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { ASSETS, VELOCITY, config } from "./config";

/** Solana devnet access. Only the server holds the RPC URL; the browser goes through Kedge's API. */
let conn: Connection | null = null;
export const connection = () => (conn ??= new Connection(config.solanaRpc(), "confirmed"));
export const solTxUrl = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const solAddrUrl = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;

const MINT = new PublicKey(ASSETS.solDusdt.mint);
const FAUCET = new PublicKey(VELOCITY.faucetProgram);
export const dusdtAta = (owner: PublicKey) => getAssociatedTokenAddressSync(MINT, owner);

/** Velocity's token-faucet `mint_to_user`: permissionless dUSDT for devnet testing (6 decimals). */
export function faucetMintIx(dest: PublicKey, amountBase: bigint): TransactionInstruction {
  const [faucetConfig] = PublicKey.findProgramAddressSync([Buffer.from("faucet_config"), MINT.toBuffer()], FAUCET);
  const [mintAuthority] = PublicKey.findProgramAddressSync([Buffer.from("mint_authority"), MINT.toBuffer()], FAUCET);
  const data = Buffer.alloc(16);
  Buffer.from([75, 194, 44, 77, 10, 65, 232, 85]).copy(data, 0);
  data.writeBigUInt64LE(amountBase, 8);
  return {
    programId: FAUCET,
    data,
    keys: [
      { pubkey: faucetConfig, isSigner: false, isWritable: false },
      { pubkey: MINT, isSigner: false, isWritable: true },
      { pubkey: dest, isSigner: false, isWritable: true },
      { pubkey: mintAuthority, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
  } as TransactionInstruction;
}

/** dUSDT wallet balance (token units) and SOL balance. */
export async function balances(owner: PublicKey): Promise<{ sol: number; dusdt: number }> {
  const c = connection();
  const [lamports, tok] = await Promise.all([c.getBalance(owner), c.getTokenAccountBalance(dusdtAta(owner)).catch(() => null)]);
  return { sol: lamports / LAMPORTS_PER_SOL, dusdt: tok ? Number(tok.value.uiAmount ?? 0) : 0 };
}

export async function buildV0(payer: PublicKey, ixs: TransactionInstruction[], cu = 400_000): Promise<VersionedTransaction> {
  const { blockhash } = await connection().getLatestBlockhash("confirmed");
  const msg = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: cu }), ...ixs] }).compileToV0Message();
  return new VersionedTransaction(msg);
}

export async function sendAndConfirm(tx: VersionedTransaction, signers: Keypair[] = []): Promise<string> {
  if (signers.length) tx.sign(signers);
  const c = connection();
  const sig = await c.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
  const bh = await c.getLatestBlockhash("confirmed");
  const res = await c.confirmTransaction({ signature: sig, blockhash: tx.message.recentBlockhash, lastValidBlockHeight: bh.lastValidBlockHeight }, "confirmed");
  if (res.value.err) throw new Error(`Transaction ${sig} failed: ${JSON.stringify(res.value.err)}`);
  return sig;
}

/**
 * Test-token faucet: tops the wallet up to 0.05 devnet SOL (enough rent for a Velocity account) and mints 1,000 dUSDT.
 * The keeper pays; callers rate-limit per wallet.
 */
export async function drip(owner: PublicKey, wantSol: boolean): Promise<{ sig: string; sol: number; dusdt: number }> {
  const keeper = config.keeper();
  const { sol } = await balances(owner);
  const topSol = wantSol && sol < 0.05 ? Math.round((0.05 - sol) * LAMPORTS_PER_SOL) : 0;
  const ixs: TransactionInstruction[] = [
    createAssociatedTokenAccountIdempotentInstruction(keeper.publicKey, dusdtAta(owner), owner, MINT),
    faucetMintIx(dusdtAta(owner), 1_000_000_000n),
  ];
  if (topSol > 0) ixs.push(SystemProgram.transfer({ fromPubkey: keeper.publicKey, toPubkey: owner, lamports: topSol }));
  const sig = await sendAndConfirm(await buildV0(keeper.publicKey, ixs, 120_000), [keeper]);
  return { sig, sol: topSol / LAMPORTS_PER_SOL, dusdt: 1000 };
}

/**
 * "Your Solana wallet" funding: an SPL Token Approve makes the keeper a capped delegate of the user's dUSDT account.
 * cap = null builds the SPL Revoke instead. Unsigned; the user's wallet signs and pays the fee.
 */
export async function buildAllowanceTx(owner: PublicKey, keeper: PublicKey, capUsd: number | null): Promise<VersionedTransaction> {
  const ata = dusdtAta(owner);
  const ix = capUsd == null
    ? createRevokeInstruction(ata, owner)
    : createApproveCheckedInstruction(ata, MINT, keeper, owner, BigInt(Math.round(capUsd * 10 ** ASSETS.solDusdt.decimals)), ASSETS.solDusdt.decimals);
  return buildV0(owner, [ix], 100_000);
}

/** dUSDT the keeper may pull from this user's Solana wallet right now: min(delegated allowance, balance). 0 if the keeper isn't the delegate. */
export async function solanaAllowance(owner: PublicKey, keeper: PublicKey): Promise<{ allowance: number; balance: number }> {
  try {
    const a = await getAccount(connection(), dusdtAta(owner), "confirmed");
    const d = 10 ** ASSETS.solDusdt.decimals;
    const allowance = a.delegate?.equals(keeper) ? Number(a.delegatedAmount) / d : 0;
    return { allowance, balance: Number(a.amount) / d };
  } catch {
    return { allowance: 0, balance: 0 };
  }
}

/** The keeper, as SPL delegate, moves dUSDT from the user's token account to its own (then deposits it into the user's Velocity account in the same tx). */
export function pullFromUserIx(owner: PublicKey, keeper: PublicKey, usd: number): TransactionInstruction {
  return createTransferCheckedInstruction(dusdtAta(owner), MINT, dusdtAta(keeper), keeper, BigInt(Math.round(usd * 10 ** ASSETS.solDusdt.decimals)), ASSETS.solDusdt.decimals);
}
