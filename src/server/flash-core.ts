/**
 * Flash Trade (v2, Solana devnet) building blocks with no server-only import, so the keeper, the API, the unit tests
 * and the one-off devnet script share one implementation. Account layouts and instruction encodings come from the
 * IDL that ships in @flash_trade/flash-sdk-v2; Kedge builds the few instructions it needs itself with the app's own
 * web3.js, so no second web3 copy is mixed in.
 */
import { BorshAccountsCoder, BorshInstructionCoder, BN, type Idl } from "@coral-xyz/anchor";
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { PublicKey, SystemProgram, SYSVAR_INSTRUCTIONS_PUBKEY, SYSVAR_RENT_PUBKEY, TransactionInstruction } from "@solana/web3.js";
import rawIdl from "@flash_trade/flash-sdk-v2/dist/idl/perpetuals.json";
import poolConfigs from "@flash_trade/flash-sdk-v2/dist/PoolConfig.json";
import type { FlashPositionRaw, FlashRisk } from "@/lib/risk/flash-math";
import type { Side } from "@/lib/risk/engine";
export { capTopUp, flashDeposit, toEnginePosition } from "@/lib/risk/flash-math";
export type { FlashPositionRaw, FlashRisk } from "@/lib/risk/flash-math";

export const FLASH_CLUSTER = "devnet" as const;
export const FLASH_POOL_NAME = "devnet.1" as const;
export const FLASH_PROGRAM = new PublicKey("FTPP4jEWW1n8s2FEccwVfS9KCPjpndaswg7Nkkuz4ER4");
export const FLASH_ER_RPC = "https://devnet-as.magicblock.app";
/** Flash devnet's USDC. Its mint authority is a PDA of the public SPL token faucet program below. */
export const FLASH_USDC = new PublicKey("Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr");
export const TOKEN_FAUCET_PROGRAM = new PublicKey("4sN8PnN2ki2W4TFXAfzR645FWs8nimmsYeNtxM8RBK6A");
/** Fixed-point scales used by the Flash program. */
export const USD_DECIMALS = 6;
export const BPS_POWER = 10_000;
export const RATE_POWER = 1_000_000_000;

type RawPool = (typeof poolConfigs.pools)[number];
type RawCustody = { custodyAccount: string; symbol: string; mintKey: string; decimals: number; intOracleAddress: string };
type RawMarket = { marketAccount: string; targetCustody: string; collateralCustody: string; side: string; marketNameUi?: string; maxLev?: number };
const pool = poolConfigs.pools.find((p: RawPool) => p.poolName === FLASH_POOL_NAME && p.cluster === FLASH_CLUSTER) as unknown as {
  programId: string;
  poolAddress: string;
  custodies: RawCustody[];
  markets: RawMarket[];
};
if (!pool || pool.programId !== FLASH_PROGRAM.toBase58()) throw new Error("Flash devnet.1 pool config not found");

export type FlashCustody = { symbol: string; custody: PublicKey; mint: PublicKey; decimals: number; oracle: PublicKey };
export type FlashMarket = { name: string; market: PublicKey; side: Side; target: FlashCustody; collateral: FlashCustody };

export const FLASH_POOL = new PublicKey(pool.poolAddress);
export const FLASH_CUSTODIES: FlashCustody[] = pool.custodies.map((c) => ({ symbol: c.symbol, custody: new PublicKey(c.custodyAccount), mint: new PublicKey(c.mintKey), decimals: c.decimals, oracle: new PublicKey(c.intOracleAddress) }));
const custodyByKey = (k: string) => {
  const c = FLASH_CUSTODIES.find((x) => x.custody.toBase58() === k);
  if (!c) throw new Error(`Unknown Flash custody ${k}`);
  return c;
};
export const FLASH_MARKETS: FlashMarket[] = pool.markets.map((m) => ({
  name: m.marketNameUi ?? `${custodyByKey(m.targetCustody).symbol} ${m.side}`,
  market: new PublicKey(m.marketAccount),
  side: m.side === "short" ? "short" : "long",
  target: custodyByKey(m.targetCustody),
  collateral: custodyByKey(m.collateralCustody),
}));
export const flashMarket = (k: PublicKey | string) => FLASH_MARKETS.find((m) => m.market.toBase58() === (typeof k === "string" ? k : k.toBase58()));
export const USDC_CUSTODY = FLASH_CUSTODIES.find((c) => c.mint.equals(FLASH_USDC))!;

/** CoinGecko coin for each Flash target symbol that Kedge prices. */
export const FLASH_COINGECKO: Record<string, string> = { SOL: "solana", ETH: "ethereum", BTC: "bitcoin", JitoSOL: "jito-staked-sol", USDC: "usd-coin" };

/* The IDL's `program` accounts carry the mainnet id; on devnet they must point at the devnet deployment. */
const idl = JSON.parse(JSON.stringify(rawIdl).replaceAll((rawIdl as { address: string }).address, FLASH_PROGRAM.toBase58())) as Idl;
const accounts = new BorshAccountsCoder(idl);
const ixCoder = new BorshInstructionCoder(idl);

/* ---------- addresses ---------- */
const pda = (seeds: (Buffer | Uint8Array)[], program = FLASH_PROGRAM) => PublicKey.findProgramAddressSync(seeds, program)[0];
export const perpetualsPda = () => pda([Buffer.from("perpetuals")]);
export const eventAuthorityPda = () => pda([Buffer.from("__event_authority")]);
export const reallocVaultPda = () => pda([Buffer.from("realloc_vault")]);
export const ledgerPda = (owner: PublicKey) => pda([Buffer.from("user_deposit_ledger"), owner.toBuffer()]);
export const basketPda = (owner: PublicKey) => pda([Buffer.from("basket"), owner.toBuffer()]);
export const tradeVaultPda = (mint: PublicKey) => pda([Buffer.from("trade_vault"), mint.toBuffer()]);
export const tradeVaultTokenPda = (mint: PublicKey) => pda([Buffer.from("trade_vault_token_account"), mint.toBuffer()]);
export const usdcAta = (owner: PublicKey) => getAssociatedTokenAddressSync(FLASH_USDC, owner, true);

/* ---------- instructions ---------- */
const meta = (pubkey: PublicKey, isSigner = false, isWritable = false) => ({ pubkey, isSigner, isWritable });

/** Public devnet SPL token faucet: mints Flash devnet USDC to `owner`'s ATA (created if missing). `payer` signs. */
export function faucetUsdcIx(owner: PublicKey, payer: PublicKey, amountBase: bigint): TransactionInstruction {
  const data = Buffer.alloc(17);
  Buffer.from("71ad24ee26981675", "hex").copy(data, 0); // airdrop discriminator, as used by the faucet's own UI
  data.writeUInt8(255, 8); // the mint PDA's bump
  data.writeBigUInt64LE(amountBase, 9);
  return new TransactionInstruction({
    programId: TOKEN_FAUCET_PROGRAM,
    keys: [meta(FLASH_USDC, false, true), meta(usdcAta(owner), false, true), meta(owner), meta(payer, true, true), meta(SystemProgram.programId), meta(TOKEN_PROGRAM_ID), meta(ASSOCIATED_TOKEN_PROGRAM_ID), meta(SYSVAR_RENT_PUBKEY)],
    data,
  });
}

/** init_user_deposit_ledger: anyone can pay to create `owner`'s ledger; the owner does not sign. */
export function initLedgerIx(owner: PublicKey, payer: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    programId: FLASH_PROGRAM,
    keys: [meta(owner), meta(payer, true, true), meta(ledgerPda(owner), false, true), meta(SystemProgram.programId)],
    data: ixCoder.encode("init_user_deposit_ledger", { params: { deposit_capacity: 8 } }),
  });
}

/** deposit_direct: `depositor` signs and pays USDC; `owner`'s deposit ledger is credited. The owner does not sign. */
export function depositDirectIx(depositor: PublicKey, owner: PublicKey, amountBase: bigint): TransactionInstruction {
  return new TransactionInstruction({
    programId: FLASH_PROGRAM,
    keys: [
      meta(depositor, true, true),
      meta(owner),
      meta(perpetualsPda()),
      meta(usdcAta(depositor), false, true),
      meta(FLASH_USDC),
      meta(tradeVaultPda(FLASH_USDC), false, true),
      meta(tradeVaultTokenPda(FLASH_USDC), false, true),
      meta(ledgerPda(owner), false, true),
      meta(TOKEN_PROGRAM_ID),
      meta(SystemProgram.programId),
      meta(eventAuthorityPda()),
      meta(FLASH_PROGRAM),
    ],
    data: ixCoder.encode("deposit_direct", { params: { amount: new BN(amountBase.toString()) } }),
  });
}

export const createUsdcAtaIx = (payer: PublicKey, owner: PublicKey) => createAssociatedTokenAccountIdempotentInstruction(payer, usdcAta(owner), owner, FLASH_USDC);

/**
 * add_collateral_er: moves `amountBase` of the owner's ledger USDC into one position. Runs on Flash's ephemeral rollup.
 * The signer must be the owner, or a session key the owner created (which Flash scopes to the whole program, not to
 * this one instruction), so Kedge only ever builds this for the owner to sign.
 */
export function addCollateralErIx(owner: PublicKey, m: FlashMarket, amountBase: bigint): TransactionInstruction {
  const lock = m.collateral;
  const receiving = USDC_CUSTODY;
  return new TransactionInstruction({
    programId: FLASH_PROGRAM,
    keys: [
      meta(owner),
      meta(owner, true, false),
      meta(FLASH_PROGRAM), // session_token: none (the program id stands in for an absent optional account)
      meta(perpetualsPda()),
      meta(basketPda(owner), false, true),
      meta(ledgerPda(owner)),
      meta(m.market, false, true),
      meta(FLASH_POOL),
      meta(m.target.custody),
      meta(receiving.custody, false, true),
      meta(lock.custody, false, true),
      meta(m.target.oracle),
      meta(receiving.oracle),
      meta(lock.oracle),
      meta(reallocVaultPda(), false, true),
      meta(eventAuthorityPda()),
      meta(FLASH_PROGRAM),
      meta(SYSVAR_INSTRUCTIONS_PUBKEY),
    ],
    data: ixCoder.encode("add_collateral_er", { params: { collateral_delta: new BN(amountBase.toString()) } }),
  });
}

/* ---------- accounts ---------- */
const num = (v: unknown) => Number((v as BN).toString());
export type LedgerEntry = { mint: string; amount: number };
export type FlashLedger = { owner: string; deposits: LedgerEntry[]; reserved: LedgerEntry[] };
export type FlashBasket = { owner: string; positions: FlashPositionRaw[]; debits: LedgerEntry[]; pendingCredits: LedgerEntry[] };

type Raw = Record<string, unknown>;
const entries = (xs: unknown) => (xs as Raw[]).map((e) => ({ mint: (e.mint as PublicKey).toBase58(), amount: num(e.amount) }));
const oraclePrice = (p: Raw) => num(p.price) * 10 ** Number(p.exponent);

export function decodeLedger(data: Buffer): FlashLedger {
  const d = accounts.decode("UserDepositLedger", data) as Raw;
  return { owner: (d.owner as PublicKey).toBase58(), deposits: entries(d.deposits), reserved: entries(d.reserved_withdrawals) };
}
export function decodeBasket(data: Buffer): FlashBasket {
  const d = accounts.decode("Basket", data) as Raw;
  return {
    owner: (d.owner as PublicKey).toBase58(),
    debits: entries(d.debits),
    pendingCredits: entries(d.pending_credits),
    positions: (d.positions as Raw[]).map((pm) => {
      const p = pm.position as Raw;
      return {
        market: (pm.market as PublicKey).toBase58(),
        sizeAmount: num(p.size_amount),
        sizeUsd: num(p.size_usd) / 10 ** USD_DECIMALS,
        collateralUsd: num(p.collateral_usd) / 10 ** USD_DECIMALS,
        entryPrice: oraclePrice(p.entry_price as Raw),
        sizeDecimals: Number(p.size_decimals),
        openTime: num(p.open_time),
        active: Boolean(p.is_active),
      };
    }),
  };
}
/** Liquidation threshold from the custody: liabilities = size / max_leverage + exit fee (Flash SDK's own formula). */
export function decodeCustodyRisk(data: Buffer): FlashRisk {
  const d = accounts.decode("Custody", data) as Raw;
  const pricing = d.pricing as Raw;
  const fees = d.fees as Raw;
  return { maxLeverage: num(pricing.max_leverage) / BPS_POWER, closeFeeRate: num(fees.close_position) / RATE_POWER };
}

export const usdcBase = (usd: number) => BigInt(Math.round(usd * 10 ** 6));
export const ledgerUsdc = (l: FlashLedger | null) => (l?.deposits.find((d) => d.mint === FLASH_USDC.toBase58())?.amount ?? 0) / 1e6;
