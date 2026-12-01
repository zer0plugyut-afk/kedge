"use client";

import { WalletProvider } from "@solana/wallet-adapter-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { evmConfig } from "@/lib/evm-config";
import { ViewedProvider } from "./viewed";

/** React Query for Kedge's API, Solana Wallet Standard, and an injected EVM wallet for capped allowances. */
export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: 1, refetchOnWindowFocus: false } } }));
  return (
    <WagmiProvider config={evmConfig}>
      <QueryClientProvider client={qc}>
        <WalletProvider wallets={[]} autoConnect localStorageKey="kedge:wallet">
          <ViewedProvider>{children}</ViewedProvider>
        </WalletProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
