import "server-only";
import { createPublicClient, createWalletClient, erc20Abi, http, isAddress, type Chain, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arbitrumSepolia, auroraTestnet, baseSepolia, bscTestnet, sepolia } from "viem/chains";
import { chainById, type SourceChain, type SourceChainId } from "@/lib/chains";
import { config } from "./config";

const VIEM: Record<string, Chain> = {
  "base-sepolia": baseSepolia,
  "arb-sepolia": arbitrumSepolia,
  "eth-sepolia": sepolia,
  "bsc-testnet": bscTestnet,
  "aurora-testnet": auroraTestnet,
};

function evmChain(c: SourceChain): Chain {
  const chain = VIEM[c.id];
  if (!chain) throw new Error(`${c.label} is not an EVM chain`);
  return chain;
}

function rpc(c: SourceChain) {
  return (c.rpcEnv ? process.env[c.rpcEnv]?.trim() : undefined) || c.defaultRpc || evmChain(c).rpcUrls.default.http[0];
}

function key(): Hex | undefined {
  const raw = config.evmReserveKey();
  if (!raw) return undefined;
  return (raw.startsWith("0x") ? raw : `0x${raw}`) as Hex;
}

export function evmReserveAddress(): `0x${string}` | null {
  const k = key();
  if (!k) return null;
  return privateKeyToAccount(k).address;
}

function clients(c: SourceChain) {
  const k = key();
  if (!k) throw new Error("EVM_RESERVE_KEY is not set");
  const account = privateKeyToAccount(k);
  const chain = evmChain(c);
  const transport = http(rpc(c));
  return {
    account,
    pub: createPublicClient({ chain, transport }),
    wallet: createWalletClient({ account, chain, transport }),
    chain,
  };
}

export async function evmUsdcBalance(id: SourceChainId): Promise<number | null> {
  const c = chainById(id);
  if (!c?.usdc || c.family !== "evm") return null;
  const addr = evmReserveAddress();
  if (!addr) return null;
  try {
    const { pub } = clients(c);
    const raw = await pub.readContract({ address: c.usdc.token as `0x${string}`, abi: erc20Abi, functionName: "balanceOf", args: [addr] });
    return Number(raw) / 10 ** c.usdc.decimals;
  } catch {
    return null;
  }
}

export async function evmGasEth(id: SourceChainId): Promise<number | null> {
  const c = chainById(id);
  if (!c || c.family !== "evm") return null;
  const addr = evmReserveAddress();
  if (!addr) return null;
  try {
    const { pub } = clients(c);
    const raw = await pub.getBalance({ address: addr });
    return Number(raw) / 1e18;
  } catch {
    return null;
  }
}

/** ERC-20 transfer of test USDC to a Tidepool origin-chain deposit address. Returns the tx hash. */
export async function payEvmDeposit(id: SourceChainId, depositAddress: string, amountBase: bigint): Promise<string> {
  const c = chainById(id);
  if (!c?.usdc || c.family !== "evm") throw new Error(`${id} is not a live EVM source`);
  if (!depositAddress.startsWith("0x") || depositAddress.length !== 42) throw new Error("Tidepool did not return an EVM deposit address");
  const { wallet, pub, account, chain } = clients(c);
  const hash = await wallet.writeContract({
    address: c.usdc.token as `0x${string}`,
    abi: erc20Abi,
    functionName: "transfer",
    args: [depositAddress as `0x${string}`, amountBase],
    account,
    chain,
  });
  const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (receipt.status !== "success") throw new Error(`EVM transfer reverted (${hash})`);
  return hash;
}

export function evmPublic(c: SourceChain) {
  return createPublicClient({ chain: evmChain(c), transport: http(rpc(c)) });
}

/** The EVM address users approve: the same key that signs transferFrom while they are away. */
export const evmSpenderAddress = evmReserveAddress;

export type EvmAccountState = {
  usdc: number;
  gas: number;
  allowance: number;
  spender: `0x${string}` | null;
  token: string;
  decimals: number;
};

/** On-chain USDC balance, gas, and remaining allowance for any address. Public read; no spend. */
export async function evmAccountState(id: SourceChainId, owner: string): Promise<EvmAccountState | null> {
  const c = chainById(id);
  if (!c?.usdc || c.family !== "evm") return null;
  if (!isAddress(owner)) return null;
  const spender = evmSpenderAddress();
  try {
    const pub = evmPublic(c);
    const token = c.usdc.token as `0x${string}`;
    const decimals = c.usdc.decimals;
    const [rawBal, rawGas, rawAll] = await Promise.all([
      pub.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [owner] }),
      pub.getBalance({ address: owner }),
      spender
        ? pub.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [owner, spender] })
        : Promise.resolve(0n),
    ]);
    return {
      usdc: Number(rawBal) / 10 ** decimals,
      gas: Number(rawGas) / 1e18,
      allowance: Number(rawAll) / 10 ** decimals,
      spender,
      token: c.usdc.token,
      decimals,
    };
  } catch {
    return null;
  }
}

/** Pull `amountBase` test USDC from a user who approved the spender, into a Tidepool deposit address. */
export async function transferFromUser(id: SourceChainId, owner: `0x${string}`, depositAddress: string, amountBase: bigint): Promise<string> {
  const c = chainById(id);
  if (!c?.usdc || c.family !== "evm") throw new Error(`${id} is not a live EVM source`);
  if (!depositAddress.startsWith("0x") || depositAddress.length !== 42) throw new Error("Tidepool did not return an EVM deposit address");
  if (!isAddress(owner)) throw new Error("User EVM address is not valid");
  const { wallet, pub, account, chain } = clients(c);
  const hash = await wallet.writeContract({
    address: c.usdc.token as `0x${string}`,
    abi: erc20Abi,
    functionName: "transferFrom",
    args: [owner, depositAddress as `0x${string}`, amountBase],
    account,
    chain,
  });
  const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (receipt.status !== "success") throw new Error(`transferFrom reverted (${hash})`);
  return hash;
}
