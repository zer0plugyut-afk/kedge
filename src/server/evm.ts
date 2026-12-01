import "server-only";
import { createPublicClient, createWalletClient, erc20Abi, http, type Chain, type Hex } from "viem";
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
