"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useEffect, useState } from "react";
import { useAccount } from "@/lib/api";
import { VelocityLink } from "./venue-mark";
import { Modal, Stepper } from "./ui/extra";
import { Icon, type IconName } from "./ui/icons";
import { Button } from "./ui/ui";

const KEY = "kedge:onboarding";
const STEPS = ["Account", "Faucet", "Position", "Guard", "Next"] as const;

function stored() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return "done";
  }
}
function remember(v: "done" | "skipped") {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* private mode */
  }
}

type Page = {
  title: string;
  icon: IconName;
  body: React.ReactNode;
  cta?: { label: string; href?: string; action?: "setup" | "open" };
};

function pages(exists: boolean): Page[] {
  return [
    {
      title: exists ? "You already have a Velocity account" : "A Velocity account, owned by you",
      icon: "stack",
      body: exists ? (
        <>
          <p>This wallet already has a <VelocityLink>Velocity</VelocityLink> devnet perp account. Kedge will not create a new one. The setup flow only asks you to add Kedge as a <b className="font-medium text-ink">deposit-only delegate</b> (if it is not already) and to save your guard limits, including which chain top-ups should come from.</p>
          <p className="mt-2">Connecting never gives Kedge withdrawal rights. The Velocity program refuses a delegate withdraw — that proof is on the Guard page.</p>
        </>
      ) : (
        <>
          <p>Connecting a wallet does not, by itself, open a perp account. When you run <b className="font-medium text-ink">Set up guard</b>, Kedge creates a <VelocityLink>Velocity</VelocityLink> devnet perp account <b className="font-medium text-ink">owned by your wallet</b>. Velocity is a Solana perp DEX, forked from Drift. Only your key can withdraw or trade; Kedge can later deposit margin, nothing else.</p>
          <p className="mt-2">If this wallet already has a Velocity account, we skip creation and only ask for the delegate and your limits.</p>
        </>
      ),
      cta: { label: exists ? "Add delegate and limits" : "Set up guard", action: "setup" },
    },
    {
      title: "Get free test tokens",
      icon: "faucet",
      body: (
        <>
          <p>On the <a href="/app/faucet" className="underline decoration-ink/25 underline-offset-[3px]">Faucet</a> page you can mint test SOL for fees and Velocity dUSDT for margin. Nothing here is mainnet money. The same faucet is used inside the setup transaction when you deposit into a new account.</p>
        </>
      ),
      cta: { label: "Open the faucet", href: "/app/faucet" },
    },
    {
      title: "Open a paper position",
      icon: "position",
      body: (
        <>
          <p>Positions in Kedge are paper: they use the live CoinGecko price and your real Velocity dUSDT as margin, but they do not send a fill on Velocity. The devnet oracle is stale, so live fills are refused — we are honest about that. You still see health, liquidation distance and the keeper's decisions.</p>
        </>
      ),
      cta: { label: "Open a position", action: "open" },
    },
    {
      title: "Set up the guard and approve a cap",
      icon: "guard",
      body: (
        <>
          <p>Choose a trigger, a per-top-up cap and a daily cap, then approve a cap in your EVM wallet — <b className="font-medium text-ink">your funds, your wallet, one capped signature</b> (Ethereum, Base or Arbitrum Sepolia). While you are away the keeper can only pull up to that cap, and Tidepool routes test USDC to Velocity dUSDT on Solana devnet. The shared testnet reserve is a labelled demo/testnet fallback. Then you grant Kedge as a deposit-only delegate; it can never withdraw.</p>
          {exists ? <p className="mt-2">Because this wallet already has a Velocity account, that step is just the delegate (if needed) and the signed limits — no new account is created.</p> : null}
        </>
      ),
      cta: { label: "Set up guard", action: "setup" },
    },
    {
      title: "What happens next",
      icon: "pulse",
      body: (
        <>
          <p>One keeper serves every user, but your settings, caps, budget and decision log are yours alone. Every 15 seconds it checks CoinGecko data; if a position gets too close to liquidation, it pulls USDC from the capped allowance you approved (or the labelled testnet reserve, if you left that fallback on), settles through Tidepool, and deposits dUSDT only into your Velocity account. Every hop has a receipt in the decision log. You can revoke the delegate at any time. This walkthrough is always available from the help button in the top bar.</p>
        </>
      ),
    },
  ];
}

/** First-time walkthrough after a wallet connects. Skippable, stored in localStorage, re-openable from Help. */
export function Onboarding({ open, onOpenChange, onAction }: { open: boolean; onOpenChange: (o: boolean) => void; onAction?: (k: "setup" | "open") => void }) {
  const { publicKey } = useWallet();
  const acct = useAccount(publicKey?.toBase58());
  const exists = !!acct.data?.velocity.exists;
  const [at, setAt] = useState(0);
  const list = pages(exists);
  const page = list[at];
  const close = (remembered?: "done" | "skipped") => {
    if (remembered) remember(remembered);
    onOpenChange(false);
    setTimeout(() => setAt(0), 200);
  };
  const go = (p: Page) => {
    if (p.cta?.action) {
      close("done");
      onAction?.(p.cta.action);
    } else if (p.cta?.href) {
      close("done");
      window.location.assign(p.cta.href);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={(o) => (o ? onOpenChange(true) : close())}
      title="How Kedge works"
      size="lg"
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => close("skipped")} className="mr-auto cursor-pointer text-[13px] text-muted hover:text-ink">
            Skip
          </button>
          {at > 0 && (
            <Button variant="ghost" onClick={() => setAt((n) => n - 1)}>
              Back
            </Button>
          )}
          {page.cta && (
            <Button variant="ghost" onClick={() => go(page)}>
              {page.cta.label}
            </Button>
          )}
          {at < list.length - 1 ? (
            <Button variant="primary" onClick={() => setAt((n) => n + 1)}>
              Next
            </Button>
          ) : (
            <Button variant="primary" onClick={() => close("done")}>
              Done
            </Button>
          )}
        </div>
      }
    >
      <Stepper steps={[...STEPS]} at={at} onPick={(i) => i <= at && setAt(i)} />
      <div className="mt-5 mb-1 flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-well text-ink">
          <Icon name={page.icon} size={20} />
        </span>
        <div className="min-w-0">
          <h3 className="text-[16px] leading-5 tracking-[-0.03em]">{page.title}</h3>
          <div className="mt-2 text-[13.5px] leading-[20px] text-muted">{page.body}</div>
        </div>
      </div>
    </Modal>
  );
}

/** Opens the walkthrough the first time a wallet connects; the help button always reopens it. */
export function OnboardingHost() {
  const { publicKey } = useWallet();
  const [open, setOpen] = useState(false);
  const [seenKey, setSeenKey] = useState<string | null>(null);
  useEffect(() => {
    const pk = publicKey?.toBase58() ?? null;
    if (!pk) return;
    if (seenKey === pk) return;
    setSeenKey(pk);
    if (!stored()) setOpen(true);
  }, [publicKey, seenKey]);
  return (
    <>
      <Onboarding open={open} onOpenChange={setOpen} />
      <OnboardingHelp onOpen={() => setOpen(true)} />
    </>
  );
}

export function OnboardingHelp({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Open the walkthrough"
      title="How Kedge works"
      className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-surface text-ink/70 shadow-[0_2px_2px_rgba(0,0,0,0.04)] ring-1 ring-inset ring-ink/[0.06] hover:text-ink"
    >
      <Icon name="docs" size={18} />
    </button>
  );
}

/** Used when the help button lives in the top bar, sharing one open state via context would be heavier than this small event. */
export const OPEN_WALKTHROUGH = "kedge:open-walkthrough";
export function requestWalkthrough() {
  window.dispatchEvent(new Event(OPEN_WALKTHROUGH));
}

/** Alternative host that also listens for the help button event (used in the app shell). */
export function WalkthroughRoot({ onAction }: { onAction?: (k: "setup" | "open") => void }) {
  const { publicKey } = useWallet();
  const [open, setOpen] = useState(false);
  const [seenKey, setSeenKey] = useState<string | null>(null);
  useEffect(() => {
    const pk = publicKey?.toBase58() ?? null;
    if (!pk) return;
    if (seenKey === pk) return;
    setSeenKey(pk);
    if (!stored()) setOpen(true);
  }, [publicKey, seenKey]);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(OPEN_WALKTHROUGH, on);
    return () => window.removeEventListener(OPEN_WALKTHROUGH, on);
  }, []);
  return <Onboarding open={open} onOpenChange={setOpen} onAction={onAction} />;
}
