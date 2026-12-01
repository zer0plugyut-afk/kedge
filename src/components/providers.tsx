"use client";

import { WalletProvider } from "@solana/wallet-adapter-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ViewedProvider } from "./viewed";

/** React Query for Kedge's API, and the Solana wallet adapter (Wallet Standard wallets are detected automatically). */
export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: 1, refetchOnWindowFocus: false } } }));
  return (
    <QueryClientProvider client={qc}>
      <WalletProvider wallets={[]} autoConnect localStorageKey="kedge:wallet">
        <ViewedProvider>{children}</ViewedProvider>
      </WalletProvider>
    </QueryClientProvider>
  );
}
