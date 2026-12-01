import "server-only";
import { Account, JsonRpcProvider, KeyPairSigner, actions, type KeyPairString } from "near-api-js";
import { ASSETS, config } from "./config";

/**
 * The NEAR testnet reserve that funds top-ups: an ordinary NEAR account holding Tidepool test USDC. On mainnet this
 * would be the user's own wallet with a capped allowance; on testnet Kedge holds one shared reserve and enforces each
 * guard's caps in the keeper (see Docs → Source-chain allowance).
 */
let account: Account | null = null;
const provider = () => new JsonRpcProvider({ url: config.nearRpc() });

function reserve(): Account {
  if (!account) account = new Account(config.nearReserve.account(), provider(), KeyPairSigner.fromSecretKey(config.nearReserve.key() as KeyPairString));
  return account;
}

export const nearTxUrl = (hash: string) => `https://testnet.nearblocks.io/txns/${hash}`;

/** Reserve USDC balance (6 decimals) as a number. */
export async function reserveUsdc(): Promise<number> {
  const raw = await provider().callFunction<string>({ contractId: ASSETS.nearUsdc.contract, method: "ft_balance_of", args: { account_id: config.nearReserve.account() } });
  return Number(raw ?? 0) / 10 ** ASSETS.nearUsdc.decimals;
}

/** Pays a Tidepool deposit address: registers storage for it and transfers USDC in one transaction. Returns the tx hash. */
export async function payDeposit(depositAddress: string, amountBase: bigint): Promise<string> {
  const res = await reserve().signAndSendTransaction({
    receiverId: ASSETS.nearUsdc.contract,
    actions: [
      actions.functionCall("storage_deposit", { account_id: depositAddress, registration_only: true }, BigInt(30e12), BigInt("1250000000000000000000")),
      actions.functionCall("ft_transfer", { receiver_id: depositAddress, amount: amountBase.toString(), memo: "kedge top-up" }, BigInt(30e12), BigInt(1)),
    ],
    waitUntil: "FINAL",
  });
  const failure = (res.status as { Failure?: unknown }).Failure;
  if (failure) throw new Error(`NEAR transfer failed: ${JSON.stringify(failure).slice(0, 200)}`);
  return res.transaction.hash as string;
}
