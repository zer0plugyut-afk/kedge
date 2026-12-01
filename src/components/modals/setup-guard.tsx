"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, useAccount } from "@/lib/api";
import { DEFAULT_GUARD } from "@/lib/risk/engine";
import { useKedgeWallet } from "@/lib/solana-client";
import type { Account, Guard } from "@/lib/types";
import { FlowFooter, useFlow, type Step } from "../flow";
import { TxLinks } from "../kit";
import { AmountWell, Field, Modal, Stepper, inputCls } from "../ui/extra";
import { Icon } from "../ui/icons";
import { FundingSourceFields, type FundingDraft, approveFundingCap } from "../funding-source";
import { StatusNote } from "../ui/ui";
import { VelocityLink } from "../venue-mark";
import { WalletChip } from "../wallet";
import { DEFAULT_WALLET_CHAIN, chainById, isLiveEvmSourceChain } from "@/lib/chains";
import { useAccount as useEvmAccount, useSwitchChain, useWriteContract } from "wagmi";

type Ctx = { wallet: string; account?: Account };

/**
 * Set up guard: page 1 picks the deposit, limits and funding source; page 2 runs the live steps
 * (test SOL → one wallet-signed transaction for account + deposit + delegate → capped EVM approve, if chosen → signed guard settings).
 */
export function SetupGuardModal({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { wallet } = useKedgeWallet();
  const acct = useAccount(wallet);
  const [page, setPage] = useState(0);
  const [deposit, setDeposit] = useState("500");
  const [g, setG] = useState({ triggerHealth: "30", maxTopUp: "25", dailyCap: "100" });
  const [funding, setFunding] = useState<FundingDraft>({
    fundingSource: "wallet",
    fallbackToReserve: true,
    sourceChain: DEFAULT_WALLET_CHAIN,
    evmAddress: null,
    evmAllowanceCap: 50,
  });
  useEffect(() => {
    const g = acct.data?.guard;
    if (!g) return;
    setFunding({
      fundingSource: g.fundingSource ?? "wallet",
      fallbackToReserve: g.fallbackToReserve !== false,
      sourceChain: g.fundingSource === "reserve" ? (g.sourceChain ?? DEFAULT_WALLET_CHAIN) : (isLiveEvmSourceChain(g.sourceChain) ? g.sourceChain : DEFAULT_WALLET_CHAIN),
      evmAddress: g.evmAddress ?? null,
      evmAllowanceCap: g.evmAllowanceCap || 50,
    });
  }, [acct.data?.guard]);
  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) setTimeout(() => setPage(0), 200);
  };
  return (
    <Modal open={open} onOpenChange={close} title="Set up guard">
      {!wallet ? (
        <div className="space-y-4">
          <p className="text-[14px] leading-5 text-muted">Connect a Solana wallet (devnet). You'll sign one transaction and one message. Test SOL and dUSDT are free from the faucet.</p>
          <WalletChip />
        </div>
      ) : (
        <>
          <Stepper steps={["Limits", "Run"]} at={page} onPick={(i) => i < page && setPage(i)} />
          <div className="mt-5">
            {page === 0 ? (
              <Limits deposit={deposit} setDeposit={setDeposit} g={g} setG={setG} funding={funding} setFunding={setFunding} account={acct.data} onNext={() => setPage(1)} />
            ) : (
              <Run wallet={wallet} account={acct.data} deposit={Number(deposit)} guard={{ ...DEFAULT_GUARD, triggerHealth: Number(g.triggerHealth), maxTopUp: Number(g.maxTopUp), dailyCap: Number(g.dailyCap), sourceChain: funding.sourceChain, fundingSource: funding.fundingSource, fallbackToReserve: funding.fallbackToReserve, evmAddress: funding.evmAddress, evmAllowanceCap: funding.evmAllowanceCap }} onClose={() => close(false)} />
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

function Limits({ deposit, setDeposit, g, setG, funding, setFunding, account, onNext }: { deposit: string; setDeposit: (v: string) => void; g: { triggerHealth: string; maxTopUp: string; dailyCap: string }; setG: (v: { triggerHealth: string; maxTopUp: string; dailyCap: string }) => void; funding: FundingDraft; setFunding: (v: FundingDraft) => void; account?: Account; onNext: () => void }) {
  const exists = !!account?.velocity.exists;
  const d = Number(deposit);
  const t = Number(g.triggerHealth), m = Number(g.maxTopUp), c = Number(g.dailyCap);
  const walletOk = funding.fundingSource !== "wallet" || (!!funding.evmAddress && funding.evmAllowanceCap >= 1 && isLiveEvmSourceChain(funding.sourceChain));
  const bad = (!exists && !(d >= 10 && d <= 1000)) || !(t >= 5 && t < 55) || !(m >= 1 && m <= 50) || !(c >= m && c <= 200) || !walletOk;
  return (
    <div className="space-y-4">
      {exists ? (
        <StatusNote tone="ok">This wallet already has a <VelocityLink>Velocity</VelocityLink> devnet account ({account!.velocity.collateral.toFixed(2)} dUSDT). Kedge will not create a new one — only the deposit-only delegate (if needed) and your limits.</StatusNote>
      ) : (
        <AmountWell label="Deposit into Velocity" value={deposit} onChange={setDeposit} suffix={<span className="pr-2 text-[14px] text-muted">dUSDT</span>} hint="Creates a Velocity devnet perp account owned by your wallet and mints this dUSDT from Velocity's faucet in the same transaction." />
      )}
      <div className="grid grid-cols-3 gap-2">
        <Field label="Trigger health">
          <input className={inputCls} inputMode="numeric" value={g.triggerHealth} onChange={(e) => setG({ ...g, triggerHealth: e.target.value })} />
        </Field>
        <Field label="Max top-up">
          <input className={inputCls} inputMode="decimal" value={g.maxTopUp} onChange={(e) => setG({ ...g, maxTopUp: e.target.value })} />
        </Field>
        <Field label="Daily cap">
          <input className={inputCls} inputMode="decimal" value={g.dailyCap} onChange={(e) => setG({ ...g, dailyCap: e.target.value })} />
        </Field>
      </div>
      <FundingSourceFields value={funding} onChange={setFunding} />
      <ul className="space-y-1.5 rounded-2xl bg-well px-4 py-3 text-[12.5px] leading-[18px] text-muted">
        <li className="flex gap-2"><Icon name="lock" size={14} className="mt-0.5 text-ink/60" />Kedge becomes a delegate that can deposit into your <VelocityLink>Velocity</VelocityLink> account. The program refuses its withdrawals.</li>
        <li className="flex gap-2"><Icon name="bridge" size={14} className="mt-0.5 text-ink/60" />Your funds, your wallet, one capped signature. The keeper may pull at most {m || "–"} each and {c || "–"} a day from the allowance you approve, and every top-up lands only in this Velocity account. It can never withdraw.</li>
        <li className="flex gap-2"><Icon name="x-circle" size={14} className="mt-0.5 text-ink/60" />Revoke any time on the Guard page; one signature removes the delegate.</li>
      </ul>
      <button type="button" disabled={bad} onClick={onNext} className="btn-ink inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full text-[16px] text-white disabled:cursor-not-allowed disabled:opacity-45 dark:text-white">
        Review steps <Icon name="arrow-right" size={17} />
      </button>
    </div>
  );
}

function Run({ wallet, account, deposit, guard, onClose }: { wallet: string; account?: Account; deposit: number; guard: Guard; onClose: () => void }) {
  const qc = useQueryClient();
  const { signAndSend, signAction } = useKedgeWallet();
  const evm = useEvmAccount();
  const { writeContractAsync } = useWriteContract();
  const { switchChainAsync } = useSwitchChain();
  const evmRef = useRef({ evm, writeContractAsync, switchChainAsync });
  evmRef.current = { evm, writeContractAsync, switchChainAsync };
  const exists = !!account?.velocity.exists;
  const delegateOk = !!account?.delegateOk;
  const steps = useMemo<Step<Ctx>[]>(() => {
    const out: Step<Ctx>[] = [];
    if ((account?.balances.sol ?? 0) < 0.04 && !exists)
      out.push({
        label: "Get test SOL for account rent",
        hint: "From Kedge's faucet, no wallet prompt",
        run: async () => {
          const r = await api<{ sig: string; url: string }>("/api/faucet", { body: { wallet, sol: true } });
          return { detail: <TxLinks txs={[{ label: "Faucet", url: r.url, hash: r.sig }]} /> } as Partial<Ctx>;
        },
      });
    if (!exists)
      out.push({
        label: `Create your Velocity account, deposit ${deposit} dUSDT, add Kedge as delegate`,
        hint: "One transaction in your wallet",
        run: async () => {
          const r = await signAndSend("setup", () => api("/api/tx/setup", { body: { wallet, deposit } }));
          return { detail: <TxLinks txs={[{ label: "Solana tx", url: r.url, hash: r.sig }]} /> } as Partial<Ctx>;
        },
      });
    else if (!delegateOk)
      out.push({
        label: "Add Kedge as deposit-only delegate",
        hint: "One transaction in your wallet",
        run: async () => {
          const r = await signAndSend("delegate", () => api("/api/tx/delegate", { body: { wallet } }));
          return { detail: <TxLinks txs={[{ label: "Solana tx", url: r.url, hash: r.sig }]} /> } as Partial<Ctx>;
        },
      });
    if (guard.fundingSource === "wallet") {
      out.push({
        label: `Approve Kedge to pull up to ${guard.evmAllowanceCap} USDC from your wallet`,
        hint: "One signature in your EVM wallet. Capped, revocable, and the keeper can never withdraw from Velocity.",
        run: async () => {
          const { evm: evmNow, writeContractAsync: write, switchChainAsync: switchChain } = evmRef.current;
          const accountAddr = evmNow.address ?? (guard.evmAddress as `0x${string}` | null);
          if (!accountAddr || !isLiveEvmSourceChain(guard.sourceChain) || evmNow.chainId == null) {
            throw new Error("Connect your EVM wallet on the previous page first");
          }
          const src = await api<{ spender: `0x${string}` | null }>(`/api/evm/source?chain=${guard.sourceChain}&owner=${accountAddr}`);
          if (!src.spender) throw new Error("Could not read the Kedge spender for this chain");
          const hash = await approveFundingCap({
            chain: guard.sourceChain,
            cap: guard.evmAllowanceCap,
            spender: src.spender,
            write,
            switchChain,
            account: accountAddr,
            chainId: evmNow.chainId,
          });
          return { detail: <TxLinks txs={[{ label: "Approve", url: chainById(guard.sourceChain)?.explorerTx?.(hash) ?? hash, hash }]} /> } as Partial<Ctx>;
        },
      });
    }
    out.push({
      label: "Save your guard limits",
      hint: "A signed message, free",
      run: async () => {
        await signAction("save-guard", guard, "/api/guard");
        await qc.invalidateQueries({ queryKey: ["account"] });
      },
    });
    return out;
    // Steps are fixed once the run page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const flow = useFlow(steps, () => ({ wallet, account }));
  return (
    <div className="space-y-4">
      {flow.view}
      <FlowFooter flow={flow} cta="Start" onClose={onClose} doneText="Guard is on. Open a position and the keeper will watch it." />
    </div>
  );
}
