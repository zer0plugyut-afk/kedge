"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { NETWORK_KEY, type NetworkMode } from "@/lib/network";
import { Segmented } from "./ui/ui";
import { Icon } from "./ui/icons";

const Ctx = createContext<{ mode: NetworkMode; setMode: (m: NetworkMode) => void }>({ mode: "testnet", setMode: () => {} });
export const useNetwork = () => useContext(Ctx);

export function NetworkProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<NetworkMode>("testnet");
  const [ready, setReady] = useState(false);
  const path = usePathname();
  const setMode = useCallback((m: NetworkMode) => {
    setModeState(m);
    try { localStorage.setItem(NETWORK_KEY, m); } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    try {
      const v = localStorage.getItem(NETWORK_KEY);
      if (v === "mainnet" || v === "testnet") setModeState(v);
    } catch { /* ignore */ }
    setReady(true);
  }, []);
  // Visiting /app/mainnet is a request to work in Mainnet dry-run mode.
  useEffect(() => {
    if (!ready) return;
    if (path === "/app/mainnet" && mode !== "mainnet") setMode("mainnet");
  }, [path, ready, mode, setMode]);
  return <Ctx.Provider value={{ mode: ready ? mode : "testnet", setMode }}>{children}</Ctx.Provider>;
}

export function NetworkSwitch() {
  const { mode, setMode } = useNetwork();
  const router = useRouter();
  const path = usePathname();
  const onChange = (v: "Testnet" | "Mainnet") => {
    const next: NetworkMode = v === "Mainnet" ? "mainnet" : "testnet";
    setMode(next);
    if (next === "mainnet" && path && ["/app", "/app/positions", "/app/guard", "/app/log", "/app/faucet"].includes(path)) router.push("/app/mainnet");
    if (next === "testnet" && path === "/app/mainnet") router.push("/app");
  };
  return (
    <span className="inline-flex items-center gap-1.5">
      <Segmented options={["Testnet", "Mainnet"] as const} value={mode === "mainnet" ? "Mainnet" : "Testnet"} onChange={onChange} label="Network" />
      {mode === "mainnet" && (
        <span className="hidden items-center rounded-full bg-tail/20 px-2 py-0.5 text-[11px] font-medium tracking-wide text-tail-ink uppercase sm:inline-flex">Dry run</span>
      )}
    </span>
  );
}

export function MainnetBanner() {
  const { mode } = useNetwork();
  if (mode !== "mainnet") return null;
  return (
    <div className="rise-in mb-5 flex flex-wrap items-center gap-3 rounded-2xl bg-tail/[0.12] px-4 py-3 text-[13.5px] leading-5 ring-1 ring-inset ring-tail/35">
      <Icon name="eye" size={18} className="text-tail-ink" />
      <span className="min-w-0 flex-1">
        <b className="font-medium text-ink">Mainnet mode is a dry run.</b> Kedge reads live Phoenix and Velocity positions and runs the same CoinGecko risk engine, but it <b>never signs or sends a mainnet transaction</b> and it never spends funds.
      </span>
    </div>
  );
}
