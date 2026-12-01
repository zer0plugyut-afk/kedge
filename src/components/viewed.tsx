"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useStatus } from "@/lib/api";

/**
 * Which account the app shows: the connected wallet's, or the public demo account (a server-held devnet wallet with a
 * real Velocity account) so anyone can watch the keeper without connecting.
 */
type Viewed = { wallet: string | null; isDemo: boolean; mine: string | null; demo: string | null; showDemo: boolean; setShowDemo: (v: boolean) => void };
const Ctx = createContext<Viewed>({ wallet: null, isDemo: true, mine: null, demo: null, showDemo: false, setShowDemo: () => {} });

export function ViewedProvider({ children }: { children: ReactNode }) {
  const { publicKey } = useWallet();
  const status = useStatus();
  const [showDemo, setShowDemo] = useState(false);
  const mine = publicKey?.toBase58() ?? null;
  const demo = status.data?.demoWallet ?? null;
  useEffect(() => setShowDemo(false), [mine]);
  const isDemo = !mine || showDemo;
  return <Ctx.Provider value={{ wallet: isDemo ? demo : mine, isDemo, mine, demo, showDemo, setShowDemo }}>{children}</Ctx.Provider>;
}

export const useViewed = () => useContext(Ctx);
