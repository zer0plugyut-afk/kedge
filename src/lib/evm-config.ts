"use client";

import { http, createConfig } from "wagmi";
import { injected } from "wagmi/connectors";
import { arbitrumSepolia, baseSepolia, sepolia } from "wagmi/chains";
import type { LiveEvmSourceId } from "@/lib/chains";

/** Any injected EIP-1193 wallet (MetaMask, Rabby, Coinbase Wallet, Brave, and others). */
export const evmConfig = createConfig({
  chains: [baseSepolia, sepolia, arbitrumSepolia],
  connectors: [injected({ shimDisconnect: true })],
  transports: {
    [baseSepolia.id]: http(),
    [sepolia.id]: http(),
    [arbitrumSepolia.id]: http(),
  },
  ssr: true,
});

export const EVM_CHAIN_ID = {
  "base-sepolia": baseSepolia.id,
  "arb-sepolia": arbitrumSepolia.id,
  "eth-sepolia": sepolia.id,
} as const satisfies Record<LiveEvmSourceId, typeof baseSepolia.id | typeof sepolia.id | typeof arbitrumSepolia.id>;

export function evmSourceFromChainId(id: number | undefined): LiveEvmSourceId | null {
  if (id === baseSepolia.id) return "base-sepolia";
  if (id === arbitrumSepolia.id) return "arb-sepolia";
  if (id === sepolia.id) return "eth-sepolia";
  return null;
}
