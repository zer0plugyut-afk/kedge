import "server-only";
import { PublicKey, type Keypair, type Transaction, type TransactionInstruction, type VersionedTransaction } from "@solana/web3.js";
import { BN, BulkAccountLoader, QUOTE_PRECISION, SpotBalanceType, VelocityClient, Wallet, convertToNumber, decodeUser, getTokenAmount, getUserAccountPublicKeySync, initialize, type IWallet, type SpotMarketAccount } from "@velocity-exchange/sdk";
import { VELOCITY, config } from "./config";
import { buildV0, connection, dusdtAta, faucetMintIx, sendAndConfirm } from "./solana";
import { createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { shared } from "./global";

/**
 * Velocity (Drift v2 fork) on Solana devnet. Kedge reads accounts directly (one RPC batch per keeper cycle) and only
 * ever writes two things itself: a delegate deposit into a user's account, and nothing else. Every user-side change
 * (create account, set or remove the delegate) is a transaction the user's wallet signs.
 */
initialize({ env: "devnet" });
const PROGRAM = new PublicKey(VELOCITY.programId);
export const userPda = (authority: PublicKey) => getUserAccountPublicKeySync(PROGRAM, authority, 0);

/** A wallet that can only name a public key: server-built transactions are signed in the user's own wallet. */
const watchOnly = (pk: PublicKey): IWallet => ({
  publicKey: pk,
  signTransaction: async <T extends Transaction | VersionedTransaction>(_: T): Promise<T> => { throw new Error("watch-only"); },
  signAllTransactions: async <T extends Transaction | VersionedTransaction>(_: T[]): Promise<T[]> => { throw new Error("watch-only"); },
});

function client(wallet: IWallet, authority?: PublicKey) {
  const conn = connection();
  return new VelocityClient({
    connection: conn,
    wallet,
    env: "devnet",
    authority: authority ?? wallet.publicKey,
    subAccountIds: [0],
    activeSubAccountId: 0,
    accountSubscription: { type: "polling", accountLoader: new BulkAccountLoader(conn, "confirmed", 0) },
  });
}

/**
 * Markets client: perp/spot market accounts and oracles. One client for the life of the process; its accounts are
 * re-read in place at most once a minute. (Rebuilding the client every minute leaked: each new watch-only wallet's
 * signing closures kept the previous client alive, so every old client stayed in memory.)
 */
const mc = shared("velocity-markets", () => ({ client: null as Promise<VelocityClient> | null, refreshedAt: 0, refreshing: null as Promise<void> | null }));
async function marketClient(): Promise<VelocityClient> {
  if (!mc.client) {
    const created = (async () => {
      const c = client(watchOnly(config.keeper().publicKey));
      await c.subscribe();
      return c;
    })();
    mc.client = created;
    mc.refreshedAt = Date.now();
    created.catch(() => {
      if (mc.client === created) mc.client = null;
    });
    return created;
  }
  const c = await mc.client;
  if (Date.now() - mc.refreshedAt >= 60_000 && !mc.refreshing) {
    mc.refreshedAt = Date.now();
    // Same freshness as before: reload the market and oracle accounts without building a new client.
    mc.refreshing = c.accountSubscriber
      .fetch()
      .catch(() => undefined)
      .finally(() => {
        mc.refreshing = null;
      });
  }
  return c;
}

export type VelocityMarket = { index: number; symbol: string; maintenanceRatio: number; initialRatio: number; oraclePrice: number; oracleSlot: number; currentSlot: number; oracleAgeHours: number };

/** Margin ratios and oracle state for perp markets 0–2 (SOL, BTC, ETH), straight from the market accounts. */
export async function velocityMarkets(): Promise<VelocityMarket[]> {
  const c = await marketClient();
  const slot = await connection().getSlot("confirmed");
  return [0, 1, 2].map((i) => {
    const m = c.getPerpMarketAccount(i)!;
    const o = c.getOracleDataForPerpMarket(i);
    const oracleSlot = o.slot.toNumber();
    return {
      index: i,
      symbol: String.fromCharCode(...m.name).trim(),
      maintenanceRatio: m.marginRatioMaintenance / 10_000,
      initialRatio: m.marginRatioInitial / 10_000,
      oraclePrice: convertToNumber(o.price, new BN(1_000_000)),
      oracleSlot,
      currentSlot: slot,
      oracleAgeHours: ((slot - oracleSlot) * 0.4) / 3600,
    };
  });
}

export type VelocityAccount = { authority: string; user: string; exists: boolean; delegate: string | null; collateral: number; name: string };

/** Reads many users' Velocity accounts in one RPC batch: dUSDT collateral and delegate. */
export async function readAccounts(authorities: string[]): Promise<Map<string, VelocityAccount>> {
  const out = new Map<string, VelocityAccount>();
  if (!authorities.length) return out;
  const c = await marketClient();
  const spot = c.getSpotMarketAccount(0) as SpotMarketAccount;
  const pdas = authorities.map((a) => userPda(new PublicKey(a)));
  for (let i = 0; i < pdas.length; i += 100) {
    const infos = await connection().getMultipleAccountsInfo(pdas.slice(i, i + 100), "confirmed");
    infos.forEach((info, j) => {
      const authority = authorities[i + j];
      const user = pdas[i + j].toBase58();
      if (!info) return out.set(authority, { authority, user, exists: false, delegate: null, collateral: 0, name: "" });
      const u = decodeUser(info.data as Buffer);
      const pos = u.spotPositions.find((p) => p.marketIndex === 0 && !p.scaledBalance.isZero());
      const isDeposit = pos ? "deposit" in pos.balanceType : true;
      const amount = pos ? convertToNumber(getTokenAmount(pos.scaledBalance, spot, isDeposit ? SpotBalanceType.DEPOSIT : SpotBalanceType.BORROW), QUOTE_PRECISION) : 0;
      const delegate = u.delegate.equals(PublicKey.default) ? null : u.delegate.toBase58();
      out.set(authority, { authority, user, exists: true, delegate, collateral: isDeposit ? amount : -amount, name: String.fromCharCode(...u.name).replace(/\0/g, "").trim() });
    });
  }
  return out;
}

const base = (usd: number) => new BN(Math.round(usd * 1e6));

/**
 * One wallet-signed transaction that sets a user up: dUSDT from the Velocity devnet faucet, the Velocity account
 * (user stats + sub-account 0), a deposit of that dUSDT, and the Kedge keeper as delegate. Returns it unsigned.
 */
export async function buildSetupTx(owner: PublicKey, depositUsd: number): Promise<VersionedTransaction> {
  const c = client(watchOnly(owner));
  await c.subscribe();
  try {
    const ata = dusdtAta(owner);
    const mint = new PublicKey(VELOCITY.quoteMint);
    const [init, user] = await c.getInitializeUserAccountIxs(0, "kedge");
    const deposit = await c.getDepositInstruction(base(depositUsd), 0, ata, 0, false, false);
    const delegate = await c.getUpdateUserDelegateIx(config.keeper().publicKey, { subAccountId: 0, userAccountPublicKey: user, authority: owner });
    return await buildV0(owner, [createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, mint), faucetMintIx(ata, BigInt(depositUsd * 1e6)), ...init, deposit, delegate]);
  } finally {
    await c.unsubscribe();
  }
}

/** Sets (or, with `null`, removes) the delegate on an existing account. Unsigned; the owner signs. */
export async function buildDelegateTx(owner: PublicKey, delegate: PublicKey | null): Promise<VersionedTransaction> {
  const c = client(watchOnly(owner));
  const ix = await c.getUpdateUserDelegateIx(delegate ?? PublicKey.default, { subAccountId: 0, userAccountPublicKey: userPda(owner), authority: owner });
  return buildV0(owner, [ix], 60_000);
}

/** Deposits into a user's own wallet's Velocity account from their dUSDT. Unsigned; the owner signs. */
export async function buildDepositTx(owner: PublicKey, usd: number, mintFirst: boolean): Promise<VersionedTransaction> {
  const c = client(watchOnly(owner));
  await c.subscribe();
  try {
    const ata = dusdtAta(owner);
    const ix = await c.getDepositInstruction(base(usd), 0, ata, 0, false, true);
    const pre = mintFirst ? [createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, new PublicKey(VELOCITY.quoteMint)), faucetMintIx(ata, BigInt(Math.round(usd * 1e6)))] : [];
    return await buildV0(owner, [...pre, ix]);
  } finally {
    await c.unsubscribe();
  }
}

/**
 * The keeper's one write: deposit dUSDT from its own token account into `owner`'s Velocity account, as that account's
 * delegate. The program lets a delegate deposit but refuses withdrawals (see Docs → Delegate access).
 */
/** Deposit as delegate from the keeper's dUSDT account. `pre` instructions run first in the same transaction (e.g. a pull through the keeper's SPL allowance). */
export async function delegateDeposit(keeper: Keypair, owner: PublicKey, usd: number, pre: TransactionInstruction[] = []): Promise<string> {
  const c = client(new Wallet(keeper), owner);
  await c.subscribe();
  try {
    const ix = await c.getDepositInstruction(base(usd), 0, dusdtAta(keeper.publicKey), 0, false, true);
    return await sendAndConfirm(await buildV0(keeper.publicKey, [...pre, ix]), [keeper]);
  } finally {
    await c.unsubscribe();
  }
}
