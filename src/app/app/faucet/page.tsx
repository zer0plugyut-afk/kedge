"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Addr, SectionCard, Stat, TxLinks } from "@/components/kit";
import { PageHead } from "@/components/page-head";
import { Icon } from "@/components/ui/icons";
import { Button, StatusNote } from "@/components/ui/ui";
import { WalletChip } from "@/components/wallet";
import { api, useAccount, useStatus } from "@/lib/api";
import { nearAddr, num, solAddr, usd } from "@/lib/format";
import { useKedgeWallet } from "@/lib/solana-client";

export default function FaucetPage() {
  const { wallet } = useKedgeWallet();
  const acct = useAccount(wallet);
  const status = useStatus();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ sig: string; url: string; sol: number; dusdt: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const claim = async () => {
    setBusy(true);
    setErr(null);
    try {
      setRes(await api("/api/faucet", { body: { wallet, sol: true } }));
      await qc.invalidateQueries({ queryKey: ["account"] });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageHead title="Faucet" sub="Everything here is testnet. Test tokens are free and worth nothing." />
      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title="Your wallet" icon="wallet">
          {wallet ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-2xl bg-well px-4 py-3">
                <span className="text-[13px] text-muted">Address</span>
                <Addr value={wallet} href={solAddr(wallet)} />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Stat label="Devnet SOL" value={num(acct.data?.balances.sol, 3)} icon="coins" />
                <Stat label="dUSDT in wallet" value={num(acct.data?.balances.dusdt, 2)} icon="dollar" />
              </div>
              <Button variant="primary" icon="faucet" size="lg" className="w-full" loading={busy} onClick={() => void claim()}>
                Get 1,000 dUSDT + SOL for rent
              </Button>
              {res && (
                <StatusNote tone="ok">
                  Sent {res.dusdt} dUSDT{res.sol ? ` and ${res.sol.toFixed(3)} SOL` : ""}. <TxLinks txs={[{ label: "Faucet tx", url: res.url, hash: res.sig }]} />
                </StatusNote>
              )}
              {err && <StatusNote tone="err">{err}</StatusNote>}
              <p className="text-[12px] leading-4 text-muted">Once per wallet every 12 hours. dUSDT is Velocity's devnet collateral (mint GqmE…L7v6), minted through Velocity's own faucet program. Need more SOL? <a className="underline" href="https://faucet.solana.com" target="_blank" rel="noreferrer">faucet.solana.com</a>.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-[13.5px] text-muted">Connect a Solana wallet to receive test tokens.</p>
              <WalletChip />
            </div>
          )}
        </SectionCard>
        <SectionCard title="Where top-ups come from" icon="bridge">
          <div className="space-y-3 text-[13.5px] leading-5 text-ink/75">
            <p>Top-ups are built for NEAR Intents. On testnet you can fund your guard from any Tidepool-supported chain; the swap runs on <a className="underline" href="https://www.usetidepool.tech" target="_blank" rel="noopener">Tidepool</a>, a free testnet version of NEAR Intents, and lands as dUSDT on Solana devnet, in your Velocity account only. You don't need to fund this yourself.</p>
            <div className="grid grid-cols-2 gap-2.5">
              <Stat label="NEAR reserve" value={usd(status.data?.treasury.reserveUsdc)} sub="test USDC" icon="bridge" />
              <Stat label="Keeper SOL" value={num(status.data?.treasury.keeperSol, 3)} sub="pays Solana fees" icon="robot" />
            </div>
            {status.data && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
                <span className="text-muted">Reserve</span>
                <Addr value={status.data.treasury.reserveAccount} href={nearAddr(status.data.treasury.reserveAccount)} head={8} tail={8} />
                <span className="text-muted">Keeper</span>
                <Addr value={status.data.treasury.keeper} href={solAddr(status.data.treasury.keeper)} />
              </div>
            )}
            <p className="text-[12px] text-muted">
              <Icon name="info" size={13} className="mr-1 inline" />
              Tidepool's own faucet (more test assets on 10+ chains) is at <a className="underline" href="https://app.usetidepool.tech/faucet" target="_blank" rel="noreferrer">app.usetidepool.tech/faucet</a>.
            </p>
          </div>
        </SectionCard>
      </div>
    </>
  );
}
