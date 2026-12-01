"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import { useAccount, useStatus } from "@/lib/api";
import { ago } from "@/lib/format";
import { CoinGeckoMark } from "./coingecko-mark";
import { Brand } from "./brand";
import { useTick } from "./kit";
import { OpenPositionModal } from "./modals/open-position";
import { SetupGuardModal } from "./modals/setup-guard";
import { ThemeToggle } from "./theme-toggle";
import { Icon, type IconName } from "./ui/icons";
import { Button, Segmented } from "./ui/ui";
import { useViewed } from "./viewed";
import { requestWalkthrough, WalkthroughRoot } from "./onboarding";
import { MainnetBanner, NetworkSwitch, useNetwork } from "./network-mode";
import { WalletChip } from "./wallet";

const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/app", label: "Overview", icon: "overview" },
  { href: "/app/positions", label: "Positions", icon: "position" },
  { href: "/app/guard", label: "Guard", icon: "guard" },
  { href: "/app/log", label: "Decision log", icon: "log" },
  { href: "/app/replay", label: "Replay a crash", icon: "replay" },
  { href: "/app/backtest", label: "Backtest", icon: "backtest" },
  { href: "/app/phoenix", label: "Phoenix watch", icon: "phoenix" },
  { href: "/app/flash", label: "Flash watch", icon: "bolt" },
  { href: "/app/mainnet", label: "Mainnet dry run", icon: "eye" },
  { href: "/app/data", label: "CoinGecko data", icon: "pulse" },
];
const NAV_BOTTOM: { href: string; label: string; icon: IconName }[] = [
  { href: "/app/docs", label: "Docs", icon: "docs" },
  { href: "/app/faucet", label: "Faucet", icon: "faucet" },
];

type ModalKind = "setup" | "open" | null;
const ModalCtx = createContext<(k: ModalKind) => void>(() => {});
export const useOpenModal = () => useContext(ModalCtx);

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [modal, setModal] = useState<ModalKind>(null);
  const active = (href: string) => (href === "/app" ? path === "/app" : path.startsWith(href));
  return (
    <ModalCtx.Provider value={setModal}>
      <div className="trade-grid min-h-dvh text-ink">
        <TopBar />
        <div className="flex">
          <aside className="glass-side sticky top-[72px] hidden h-[calc(100dvh-72px)] w-[17rem] shrink-0 flex-col p-4 lg:flex">
            <PrimaryAction />
            <nav className="mt-3 flex flex-1 flex-col gap-1" aria-label="App">
              {NAV.map((n) => (
                <NavItem key={n.href} {...n} active={active(n.href)} />
              ))}
            </nav>
            <nav className="flex flex-col gap-1" aria-label="Help">
              {NAV_BOTTOM.map((n) => (
                <NavItem key={n.href} {...n} active={active(n.href)} />
              ))}
              <KeeperCard />
            </nav>
          </aside>
          <div className="min-w-0 flex-1">
            <nav className="scrollbar-none sticky top-[72px] z-30 flex gap-1 overflow-x-auto border-b border-ink/[0.06] bg-paper/80 px-3 py-2 backdrop-blur-xl lg:hidden" aria-label="App">
              {[...NAV, ...NAV_BOTTOM].map((n) => (
                <Link key={n.href} href={n.href} className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[14px] ${active(n.href) ? "bg-ink text-on-ink" : "text-ink/60"}`}>
                  <Icon name={n.icon} size={15} />
                  {n.label}
                </Link>
              ))}
            </nav>
            <main className="mx-auto w-full max-w-[1240px] px-4 pt-6 pb-20 sm:px-6 lg:px-8">
              <MainnetBanner />
              <DemoBanner />
              {children}
            </main>
          </div>
        </div>
      </div>
      <SetupGuardModal open={modal === "setup"} onOpenChange={(o) => setModal(o ? "setup" : null)} />
      <OpenPositionModal open={modal === "open"} onOpenChange={(o) => setModal(o ? "open" : null)} />
      <WalkthroughRoot onAction={setModal} />
    </ModalCtx.Provider>
  );
}

function NavItem({ href, label, icon, active }: { href: string; label: string; icon: IconName; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex h-11 items-center gap-3 rounded-full px-3.5 text-[15px] tracking-[-0.02em] transition-colors ${active ? "bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-inset ring-ink/[0.06]" : "text-ink/[0.58] hover:bg-ink/[0.035] hover:text-ink"}`}
    >
      <Icon name={icon} size={20} weight={active ? "duotone" : "regular"} />
      {label}
    </Link>
  );
}

/** The sidebar's main button: set up a guard first, then open positions. */
function PrimaryAction() {
  const { mode } = useNetwork();
  const open = useOpenModal();
  const { mine } = useViewed();
  const acct = useAccount(mine);
  const ready = !!acct.data?.velocity.exists && acct.data.delegateOk;
  if (mode === "mainnet") {
    return (
      <Button href="/app/mainnet" variant="primary" icon="eye" size="lg" className="w-full">
        Mainnet dry run
      </Button>
    );
  }
  return ready ? (
    <Button variant="primary" icon="plus" size="lg" className="w-full" onClick={() => open("open")}>
      Open position
    </Button>
  ) : (
    <Button variant="primary" icon="shield" size="lg" className="w-full" onClick={() => open("setup")}>
      Set up guard
    </Button>
  );
}

function KeeperCard() {
  const s = useStatus();
  useTick(5000);
  const k = s.data?.keeper;
  const fresh = k && Date.now() - k.lastCycle < 60_000;
  return (
    <div className="mt-3 rounded-2xl bg-surface/70 p-3 ring-1 ring-inset ring-ink/[0.05]">
      <div className="flex items-center gap-2 text-[13px]">
        <span className={`h-2 w-2 rounded-full ${fresh ? "pulse-dot bg-up" : "bg-ink/25"}`} />
        <span className="text-ink/80">Keeper {fresh ? "running" : "starting"}</span>
        <span className="ml-auto text-[12px] text-muted">{k?.lastCycle ? ago(k.lastCycle) : "–"}</span>
      </div>
      <div className="mt-1.5 text-[11.5px] leading-4 text-muted">Checks every {k ? k.cycleMs / 1000 : 15}s</div>
      <CoinGeckoMark className="mt-1.5 text-[11px]" />
    </div>
  );
}

function TopBar() {
  const { mode } = useNetwork();
  return (
    <header className="sticky top-0 z-40 flex h-[72px] items-center justify-between gap-2 border-b border-ink/[0.06] bg-paper/75 pr-3 pl-4 backdrop-blur-xl sm:pr-4 sm:pl-6">
      <Link href="/" aria-label="Kedge home" className="shrink-0">
        <Brand size={30} text="hidden text-[23px] min-[480px]:inline" />
      </Link>
      <div className="flex min-w-0 items-center gap-2">
        <NetworkSwitch />
        <span className={`hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] md:inline-flex ${mode === "mainnet" ? "bg-tail/15 text-tail-ink" : "bg-well text-ink/70"}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${mode === "mainnet" ? "bg-tail-ink" : "bg-[#9b87f5]"}`} />
          {mode === "mainnet" ? "Mainnet · dry run" : "Velocity · Solana devnet"}
        </span>
        <Link href="/app/docs" className="hidden h-10 items-center gap-1.5 rounded-full bg-surface px-3.5 text-[14px] text-ink/75 shadow-[0_2px_2px_rgba(0,0,0,0.04)] ring-1 ring-inset ring-ink/[0.06] hover:text-ink sm:inline-flex">
          <Icon name="docs" size={17} />
          Docs
        </Link>
        <Link href="/app/faucet" aria-label="Faucet: get test tokens" title="Faucet: test tokens" className="hidden h-10 w-10 sm:grid shrink-0 place-items-center rounded-full bg-surface text-ink/70 shadow-[0_2px_2px_rgba(0,0,0,0.04)] ring-1 ring-inset ring-ink/[0.06] hover:text-ink">
          <Icon name="faucet" size={18} />
        </Link>
        <button
          type="button"
          onClick={() => requestWalkthrough()}
          aria-label="How Kedge works"
          title="How Kedge works"
          className="hidden h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-surface text-ink/70 shadow-[0_2px_2px_rgba(0,0,0,0.04)] ring-1 ring-inset ring-ink/[0.06] hover:text-ink sm:grid"
        >
          <Icon name="docs" size={18} />
        </button>
        <ThemeToggle />
        <WalletChip compact />
      </div>
    </header>
  );
}

function DemoBanner() {
  const { isDemo, mine, showDemo, setShowDemo } = useViewed();
  if (!isDemo && !mine) return null;
  if (mine)
    return (
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <span className="text-[13px] text-muted">{showDemo ? "Viewing the public demo account" : "Viewing your account"}</span>
        <Segmented options={["Mine", "Demo"] as const} value={showDemo ? "Demo" : "Mine"} onChange={(v) => setShowDemo(v === "Demo")} label="Account" />
      </div>
    );
  return (
    <div className="rise-in mb-5 flex flex-wrap items-center gap-3 rounded-2xl bg-sky/20 px-4 py-3 text-[13.5px] leading-5 ring-1 ring-inset ring-sky/40">
      <Icon name="eye" size={18} className="text-sky-ink" />
      <span className="min-w-0 flex-1">
        You're watching the <b className="font-medium">public demo account</b>: a real Velocity devnet account with Kedge as its deposit-only delegate. Connect a wallet to guard your own.
      </span>
      <WalletChip compact />
    </div>
  );
}
