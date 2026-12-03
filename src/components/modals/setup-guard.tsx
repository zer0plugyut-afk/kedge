"use client";

import { useQueryClient } from "@tanstack/react-query";
import { isAddress } from "viem";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, useAccount, useEvmSource } from "@/lib/api";
import { DEFAULT_GUARD } from "@/lib/risk/engine";
import { useKedgeWallet } from "@/lib/solana-client";
import type { Account, Guard } from "@/lib/types";
import { FlowFooter, useFlow, type Step } from "../flow";
import { TxLinks } from "../kit";
import { AmountWell, Field, Modal, ModalActions, Stepper, inputCls } from "../ui/extra";
import { Icon } from "../ui/icons";
import { FundingSourceFields, type FundingDraft, approveFundingCap, evmWalletStepIssue } from "../funding-source";
import { StatusNote } from "../ui/ui";
import { VelocityLink } from "../venue-mark";
import { WalletChip } from "../wallet";
import { DEFAULT_WALLET_CHAIN, chainById, isLiveEvmSourceChain } from "@/lib/chains";
import { useAccount as useEvmAccount, useSwitchChain, useWriteContract } from "wagmi";

type Ctx = { wallet: string; account?: Account };

/**
 * Set up guard: a short four-step wizard (Limits, Funding, EVM wallet if needed, Review and sign).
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
    confidential: false,
    solanaCap: 50,
  });
  const hydrated = useRef(false);
  useEffect(() => {
    if (!open) {
      hydrated.current = false;
      return;
    }
    const saved = acct.data?.guard;
    if (!saved || hydrated.current) return;
    hydrated.current = true;
    setFunding({
      fundingSource: saved.fundingSource ?? "wallet",
      fallbackToReserve: saved.fallbackToReserve !== false,
      sourceChain: saved.fundingSource === "reserve" ? (saved.sourceChain ?? DEFAULT_WALLET_CHAIN) : (isLiveEvmSourceChain(saved.sourceChain) ? saved.sourceChain : DEFAULT_WALLET_CHAIN),
      evmAddress: saved.evmAddress && isAddress(saved.evmAddress) ? saved.evmAddress : null,
      evmAllowanceCap: saved.evmAllowanceCap || 50,
      confidential: saved.confidential === true,
      solanaCap: saved.solanaCap || 50,
    });
  }, [open, acct.data?.guard]);
  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) setTimeout(() => setPage(0), 200);
  };
  const walletMode = funding.fundingSource === "wallet";
  const labels = walletMode ? ["Limits", "Funding", "EVM wallet", "Review and sign"] : ["Limits", "Funding", "Review and sign"];
  const guard: Guard = {
    ...DEFAULT_GUARD,
    triggerHealth: Number(g.triggerHealth),
    maxTopUp: Number(g.maxTopUp),
    dailyCap: Number(g.dailyCap),
    sourceChain: funding.sourceChain,
    fundingSource: funding.fundingSource,
    fallbackToReserve: funding.fallbackToReserve,
    evmAddress: funding.evmAddress,
    evmAllowanceCap: funding.evmAllowanceCap,
    confidential: funding.confidential,
    solanaCap: funding.solanaCap,
  };
  const exists = !!acct.data?.velocity.exists;
  const d = Number(deposit);
  const t = Number(g.triggerHealth), m = Number(g.maxTopUp), c = Number(g.dailyCap);
  const limitsOk = (exists || (d >= 10 && d <= 1000)) && t >= 5 && t < 55 && m >= 1 && m <= 50 && c >= m && c <= 200;
  const fundingOk = walletMode ? isLiveEvmSourceChain(funding.sourceChain) : true;
  const evmAcct = useEvmAccount();
  const evmOwner =
    (evmAcct.address && isAddress(evmAcct.address) ? evmAcct.address : null) ??
    (funding.evmAddress && isAddress(funding.evmAddress) ? funding.evmAddress : null);
  const evmSrc = useEvmSource(isLiveEvmSourceChain(funding.sourceChain) ? funding.sourceChain : DEFAULT_WALLET_CHAIN, evmOwner);
  const evmIssue = walletMode
    ? evmWalletStepIssue({
        evmAddress: funding.evmAddress,
        connectedAddress: evmAcct.address,
        chainId: evmAcct.chainId,
        sourceChain: funding.sourceChain,
        cap: funding.evmAllowanceCap,
        allowance: evmSrc.data?.allowance,
        allowanceLoading: evmSrc.data == null && (evmSrc.isPending || evmSrc.isFetching),
        fallbackToReserve: funding.fallbackToReserve,
      })
    : null;
  const evmOk = !evmIssue;
  const nextHint =
    page === 0 && !limitsOk
      ? "Check the deposit and the limits. Trigger health is 5–54, and the max top-up cannot exceed the daily cap."
      : page === 1 && !fundingOk
        ? "Pick Ethereum Sepolia, Base Sepolia or Arbitrum Sepolia."
        : walletMode && page === 2 && evmIssue
          ? evmIssue
          : undefined;

  const footer = !wallet ? undefined : page === labels.length - 1 ? undefined : (
    <ModalActions
      onBack={page > 0 ? () => setPage((n) => n - 1) : undefined}
      onNext={() => setPage((n) => n + 1)}
      nextDisabled={page === 0 ? !limitsOk : page === 1 ? !fundingOk : !evmOk}
      hint={nextHint}
    />
  );

  return (
    <Modal open={open} onOpenChange={close} title="Set up guard" size="lg" footer={footer}>
      {!wallet ? (
        <div className="space-y-4 pb-1">
          <p className="text-[14px] leading-5 text-muted">Connect a Solana wallet (devnet). You&apos;ll sign one transaction and one message. Test SOL and dUSDT are free from the faucet.</p>
          <WalletChip />
        </div>
      ) : (
        <>
          <Stepper steps={labels} at={page} onPick={(i) => i < page && setPage(i)} />
          <div className="mt-4 pb-1">
            {page === 0 && (
              <LimitsStep deposit={deposit} setDeposit={setDeposit} g={g} setG={setG} account={acct.data} />
            )}
            {page === 1 && (
              <div className="space-y-3">
                <p className="text-[13px] leading-[18px] text-muted">Your funds, your wallet, one capped signature. The shared testnet reserve is only a labelled demo/testnet fallback.</p>
                <FundingSourceFields value={funding} onChange={setFunding} section="mode" />
              </div>
            )}
            {walletMode && page === 2 && (
              <FundingSourceFields value={funding} onChange={setFunding} section="evm" />
            )}
            {page === labels.length - 1 && (
              <Run
                wallet={wallet}
                account={acct.data}
                deposit={d}
                guard={guard}
                onBack={() => setPage((n) => n - 1)}
                onClose={() => close(false)}
              />
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

function LimitsStep({
  deposit, setDeposit, g, setG, account,
}: {
  deposit: string;
  setDeposit: (v: string) => void;
  g: { triggerHealth: string; maxTopUp: string; dailyCap: string };
  setG: (v: { triggerHealth: string; maxTopUp: string; dailyCap: string }) => void;
  account?: Account;
}) {
  const exists = !!account?.velocity.exists;
  return (
    <div className="space-y-4">
      {exists ? (
        <StatusNote tone="ok">
          This wallet already has a <VelocityLink>Velocity</VelocityLink> devnet account ({account!.velocity.collateral.toFixed(2)} dUSDT). Kedge will not create a new one — only the deposit-only delegate (if needed) and your limits.
        </StatusNote>
      ) : (
        <AmountWell label="Deposit into Velocity" value={deposit} onChange={setDeposit} suffix={<span className="pr-2 text-[14px] text-muted">dUSDT</span>} hint="Creates a Velocity devnet perp account owned by your wallet and mints this dUSDT from Velocity's faucet in the same transaction." />
      )}
      <div className="grid grid-cols-3 gap-3">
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
    </div>
  );
}

function Run({ wallet, account, deposit, guard, onBack, onClose }: { wallet: string; account?: Account; deposit: number; guard: Guard; onBack: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const { signAndSend, signAction } = useKedgeWallet();
  const evm = useEvmAccount();
  const { writeContractAsync } = useWriteContract();
  const { switchChainAsync } = useSwitchChain();
  const evmRef = useRef({ evm, writeContractAsync, switchChainAsync });
  evmRef.current = { evm, writeContractAsync, switchChainAsync };
  const exists = !!account?.velocity.exists;
  const delegateOk = !!account?.delegateOk;
  const chain = chainById(guard.sourceChain);
  const evmOwner = evm.address ?? (guard.evmAddress && isAddress(guard.evmAddress) ? guard.evmAddress : null);
  const evmSrc = useEvmSource(isLiveEvmSourceChain(guard.sourceChain) ? guard.sourceChain : null, evmOwner);
  const evmAlreadyApproved = (evmSrc.data?.allowance ?? 0) + 1e-9 >= guard.evmAllowanceCap;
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
    if (guard.fundingSource === "solana") {
      out.push({
        label: `Approve Kedge to deposit up to ${guard.solanaCap} dUSDT from your Solana wallet`,
        hint: "One SPL Token Approve in your Solana wallet. Capped and revocable; the keeper can only deposit into your Velocity account.",
        run: async () => {
          const r = await signAndSend("allowance", () => api("/api/tx/allowance", { body: { wallet, cap: guard.solanaCap } }));
          return { detail: <TxLinks txs={[{ label: "SPL Approve", url: r.url, hash: r.sig }]} /> } as Partial<Ctx>;
        },
      });
    }
    if (guard.fundingSource === "wallet" && !evmAlreadyApproved) {
      out.push({
        label: `Approve Kedge to pull up to ${guard.evmAllowanceCap} USDC from your wallet`,
        hint: "One signature in your EVM wallet. Capped, revocable, and the keeper can never withdraw from Velocity.",
        run: async () => {
          const { evm: evmNow, writeContractAsync: write, switchChainAsync: switchChain } = evmRef.current;
          const accountAddr = evmNow.address ?? (guard.evmAddress && /^0x[0-9a-fA-F]{40}$/.test(guard.evmAddress) ? (guard.evmAddress as `0x${string}`) : null);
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
    // Steps are fixed once the review page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const flow = useFlow(steps, () => ({ wallet, account }));
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-2xl bg-well px-4 py-3 text-[13px] sm:grid-cols-4">
        <div><dt className="text-muted">Trigger</dt><dd className="tabular-nums">{guard.triggerHealth}</dd></div>
        <div><dt className="text-muted">Max top-up</dt><dd className="tabular-nums">{guard.maxTopUp}</dd></div>
        <div><dt className="text-muted">Daily cap</dt><dd className="tabular-nums">{guard.dailyCap}</dd></div>
        <div className="min-w-0">
          <dt className="text-muted">Funding</dt>
          <dd className="truncate">{guard.fundingSource === "wallet" ? `Your ${chain?.short ?? "EVM"} wallet` : guard.fundingSource === "solana" ? "Your Solana wallet" : "Shared reserve"}{guard.confidential ? " · confidential" : ""}</dd>
        </div>
      </dl>
      <ul className="space-y-1.5 text-[12.5px] leading-[18px] text-muted">
        <li className="flex gap-2">
          <Icon name="lock" size={14} className="mt-0.5 shrink-0 text-ink/60" />
          <span className="min-w-0">Kedge becomes a delegate that can deposit into your <VelocityLink>Velocity</VelocityLink> account. The program refuses its withdrawals.</span>
        </li>
        <li className="flex gap-2">
          <Icon name="bridge" size={14} className="mt-0.5 shrink-0 text-ink/60" />
          <span className="min-w-0">The keeper may pull at most {guard.maxTopUp} each and {guard.dailyCap} a day, only into this account. It can never withdraw.</span>
        </li>
      </ul>
      {flow.view}
      <div className="flex items-center gap-2">
        {!flow.started && (
          <button type="button" onClick={onBack} className="inline-flex h-12 cursor-pointer items-center justify-center rounded-full px-5 text-[15px] text-ink/70 hover:bg-ink/[0.04] hover:text-ink">
            Back
          </button>
        )}
        <div className="min-w-0 flex-1">
          <FlowFooter flow={flow} cta="Start" onClose={onClose} doneText="Guard is on. Open a position and the keeper will watch it." />
        </div>
      </div>
    </div>
  );
}
