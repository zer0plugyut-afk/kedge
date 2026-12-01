"use client";

import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import { useState } from "react";
import { short, solAddr } from "@/lib/format";
import { CopyButton } from "./kit";
import { DropItem, DropSep, Dropdown, Modal } from "./ui/extra";
import { Icon } from "./ui/icons";
import { Button } from "./ui/ui";

/** Connect button, or the connected address with copy and a small menu. */
export function WalletChip({ compact = false }: { compact?: boolean }) {
  const { publicKey, disconnect, wallet } = useWallet();
  const [open, setOpen] = useState(false);
  if (!publicKey)
    return (
      <>
        <Button variant="primary" icon="wallet" size={compact ? "sm" : "md"} onClick={() => setOpen(true)}>
          {compact ? "Connect" : "Connect wallet"}
        </Button>
        <ConnectModal open={open} onOpenChange={setOpen} />
      </>
    );
  const pk = publicKey.toBase58();
  return (
    <div className="flex h-10 min-w-0 items-center gap-0.5 rounded-full bg-surface pr-1 pl-1.5 shadow-[0_2px_2px_rgba(0,0,0,0.04)] ring-1 ring-inset ring-ink/[0.06]">
      {wallet?.adapter.icon ? <img src={wallet.adapter.icon} alt="" className="h-6 w-6 shrink-0 rounded-full" /> : <Icon name="wallet" size={18} className="mx-1 text-ink/60" />}
      <span className="truncate px-1.5 font-mono text-[13px]" title={pk}>
        {short(pk, 4, 4)}
      </span>
      <CopyButton value={pk} label="Copy wallet address" />
      <Dropdown
        align="end"
        trigger={
          <button type="button" aria-label="Wallet menu" className="grid h-7 w-7 cursor-pointer place-items-center rounded-full text-ink/45 hover:bg-ink/[0.05] hover:text-ink">
            <Icon name="caret" size={14} />
          </button>
        }
      >
        <DropItem icon="external" onSelect={() => window.open(solAddr(pk), "_blank", "noopener")}>
          View on Solana Explorer
        </DropItem>
        <DropSep />
        <DropItem icon="logout" onSelect={() => void disconnect()}>
          Disconnect
        </DropItem>
      </Dropdown>
    </div>
  );
}

export function ConnectModal({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { wallets, select, connect, connecting } = useWallet();
  const [err, setErr] = useState<string | null>(null);
  const found = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);
  const pick = async (name: (typeof wallets)[number]["adapter"]["name"]) => {
    setErr(null);
    try {
      select(name);
      await new Promise((r) => setTimeout(r, 50));
      await connect().catch(() => undefined);
      onOpenChange(false);
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Connect a Solana wallet" size="sm">
      <p className="-mt-1 mb-4 text-[13.5px] leading-5 text-muted">Kedge runs on Solana devnet. Your wallet only signs; Kedge never asks for a seed phrase and can't move your funds.</p>
      {found.length ? (
        <div className="space-y-2">
          {found.map((w) => (
            <button
              key={w.adapter.name}
              type="button"
              disabled={connecting}
              onClick={() => void pick(w.adapter.name)}
              className="flex w-full cursor-pointer items-center gap-3 rounded-2xl bg-well p-3 text-left ring-1 ring-inset ring-transparent transition-[background-color,box-shadow] hover:bg-surface hover:ring-ink/[0.07]"
            >
              <img src={w.adapter.icon} alt="" className="h-9 w-9 rounded-xl" />
              <span className="flex-1 text-[15px] tracking-[-0.02em]">{w.adapter.name}</span>
              <span className="text-[12px] text-muted">Detected</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-well p-4 text-[13.5px] leading-5 text-muted">
          No Solana wallet found in this browser. Install{" "}
          <a className="text-ink underline" href="https://phantom.com" target="_blank" rel="noreferrer">
            Phantom
          </a>{" "}
          or{" "}
          <a className="text-ink underline" href="https://solflare.com" target="_blank" rel="noreferrer">
            Solflare
          </a>
          , switch it to devnet, and reload. You can still explore everything on the public demo account.
        </div>
      )}
      {err && <p className="mt-3 text-[13px] text-down">{err}</p>}
    </Modal>
  );
}
