"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { erc20Abi, isAddress, parseUnits } from "viem";
import { useAccount, useConnect, useDisconnect, useSwitchChain, useWriteContract } from "wagmi";
import { waitForTransactionReceipt } from "wagmi/actions";
import { chainById, isLiveEvmSourceChain, TIDEPOOL_FAUCET, type SourceChainId, type LiveEvmSourceId, DEFAULT_WALLET_CHAIN } from "@/lib/chains";
import { evmConfig, EVM_CHAIN_ID } from "@/lib/evm-config";
import { useEvmSource } from "@/lib/api";
import { usd } from "@/lib/format";
import { Addr } from "./kit";
import { SourceChainPicker } from "./source-chain-picker";
import { Field, inputCls } from "./ui/extra";
import { Button, StatusNote, Switch } from "./ui/ui";

export type FundingDraft = {
  fundingSource: "wallet" | "reserve" | "solana";
  fallbackToReserve: boolean;
  sourceChain: SourceChainId;
  evmAddress: string | null;
  evmAllowanceCap: number;
  /** Confidential mode for Tidepool top-ups. Default off (public). */
  confidential: boolean;
  /** dUSDT allowance for "Your Solana wallet" funding (SPL Approve to the keeper). */
  solanaCap: number;
};

export function FundingSourceFields({
  value,
  onChange,
  disabled,
  showRevoke = false,
  compact = false,
  section = "all",
}: {
  value: FundingDraft;
  onChange: (v: FundingDraft) => void;
  disabled?: boolean;
  showRevoke?: boolean;
  compact?: boolean;
  /** "mode" = tiles + chain grid; "evm" = connect / allowance; "all" = both (Guard page). */
  section?: "all" | "mode" | "evm";
}) {
  const walletMode = value.fundingSource === "wallet";
  const evmChain: LiveEvmSourceId = isLiveEvmSourceChain(value.sourceChain) ? value.sourceChain : DEFAULT_WALLET_CHAIN;
  const solanaMode = value.fundingSource === "solana";
  const setMode = (fundingSource: "wallet" | "reserve" | "solana") => {
    if (fundingSource === "wallet" && !isLiveEvmSourceChain(value.sourceChain)) {
      onChange({ ...value, fundingSource, sourceChain: DEFAULT_WALLET_CHAIN });
    } else onChange({ ...value, fundingSource });
  };
  const evm = (
    <WalletAllowance
      chain={evmChain}
      cap={value.evmAllowanceCap}
      evmAddress={value.evmAddress}
      fallback={value.fallbackToReserve}
      disabled={disabled}
      showRevoke={showRevoke}
      compact={compact}
      onCap={(evmAllowanceCap) => onChange({ ...value, evmAllowanceCap })}
      onFallback={(fallbackToReserve) => onChange({ ...value, fallbackToReserve })}
      onAddress={(evmAddress) => onChange({ ...value, evmAddress })}
    />
  );
  if (section === "evm") return evm;
  return (
    <div className="space-y-3">
      {section === "all" && (
        <div>
          <div className="mb-1 text-[14px] tracking-[-0.02em]">Your funds, your wallet, one capped signature</div>
          <p className="text-[12.5px] leading-[18px] text-muted">
            You approve a cap in your EVM wallet once. While you are away, the keeper can only <span className="font-mono text-[11.5px]">transferFrom</span> up to that cap and your daily limit, then deposits dUSDT into <b>your</b> Velocity account. It can never withdraw from Velocity. The shared testnet reserve is only a labelled demo/testnet fallback.
          </p>
        </div>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <ModeTile
          title="Your EVM wallet"
          note="One capped USDC approval, bridged by Tidepool."
          on={walletMode}
          disabled={disabled}
          onClick={() => setMode("wallet")}
        />
        <ModeTile
          title="Shared testnet reserve"
          note="Demo / testnet fallback only."
          on={value.fundingSource === "reserve"}
          disabled={disabled}
          onClick={() => setMode("reserve")}
        />
        <ModeTile
          title="Your Solana wallet"
          note="One capped dUSDT approval. Straight into Velocity."
          on={solanaMode}
          disabled={disabled}
          onClick={() => setMode("solana")}
        />
      </div>
      {solanaMode ? (
        <Field label="Solana allowance cap (dUSDT)" hint="An SPL Token Approve makes the keeper a capped delegate of your dUSDT account. It can only deposit into your Velocity account, within your per-top-up and daily caps. Revoke any time.">
          <input className={inputCls} inputMode="decimal" disabled={disabled} value={String(value.solanaCap)} onChange={(e) => onChange({ ...value, solanaCap: Number(e.target.value) || 0 })} />
        </Field>
      ) : (
        <>
          <SourceChainPicker
            value={walletMode ? evmChain : value.sourceChain}
            onChange={(sourceChain) => onChange({ ...value, sourceChain })}
            disabled={disabled}
            evmOnly={walletMode}
          />
          <ConfidentialToggle checked={value.confidential} disabled={disabled} onChange={(confidential) => onChange({ ...value, confidential })} />
        </>
      )}
      {section === "all" && walletMode && evm}
    </div>
  );
}

/** Confidential mode: Tidepool settles each top-up as a Confidential Intents swap (confidentiality "basic"). */
export function ConfidentialToggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-2xl bg-well px-3.5 py-3">
      <div className="min-w-0">
        <div className="text-[14px] tracking-[-0.02em]">Confidential mode</div>
        <p className="mt-0.5 text-[12.5px] leading-[18px] text-muted">
          Hides which wallet funded the top-up: no public transaction links your EVM wallet to your Solana account. The amount deposited into your perps margin is still visible on-chain. Confidential top-ups take longer, usually one to two minutes more. Off by default.
        </p>
      </div>
      <Switch checked={checked} onChange={onChange} label="Confidential mode" disabled={disabled} />
    </div>
  );
}

function ModeTile({ title, note, on, disabled, onClick }: { title: string; note: string; on: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`min-w-0 cursor-pointer rounded-2xl px-3.5 py-3 text-left ring-1 ring-inset transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${on ? "bg-surface text-ink ring-ink/20" : "bg-well text-ink/80 ring-transparent hover:bg-surface hover:ring-ink/[0.07]"}`}
    >
      <span className="block text-[14px] tracking-[-0.02em]">{title}</span>
      <span className="mt-0.5 block text-[12px] leading-4 text-muted">{note}</span>
    </button>
  );
}

/** Why the EVM-wallet setup step cannot continue, in plain language, or null if it can. */
export function evmWalletStepIssue(opts: {
  evmAddress: string | null;
  connectedAddress?: string | null;
  chainId?: number;
  sourceChain: SourceChainId;
  cap: number;
  allowance: number | null | undefined;
  allowanceLoading?: boolean;
  fallbackToReserve: boolean;
}): string | null {
  if (!isLiveEvmSourceChain(opts.sourceChain)) {
    return "Pick Ethereum Sepolia, Base Sepolia or Arbitrum Sepolia.";
  }
  if (!(opts.cap >= 1)) return "Set an allowance cap of at least 1 USDC.";
  const addr =
    (opts.connectedAddress && isAddress(opts.connectedAddress) ? opts.connectedAddress : null) ??
    (opts.evmAddress && isAddress(opts.evmAddress) ? opts.evmAddress : null);
  if (!addr) return "Connect your EVM wallet to continue.";
  const wanted = EVM_CHAIN_ID[opts.sourceChain];
  if (opts.chainId != null && opts.chainId !== wanted) {
    return `Switch your wallet to ${chainById(opts.sourceChain)?.label ?? "the selected network"}. Next stays off until the wallet is on that network.`;
  }
  if (opts.allowanceLoading || opts.allowance == null) return "Checking your USDC allowance…";
  if (opts.allowance + 1e-9 < opts.cap && !opts.fallbackToReserve) {
    return `Approve ${opts.cap} USDC first. Next stays off until the remaining allowance covers this cap, or you turn on the shared testnet reserve fallback.`;
  }
  return null;
}

function WalletAllowance({
  chain,
  cap,
  evmAddress,
  fallback,
  disabled,
  showRevoke,
  compact: _compact,
  onCap,
  onFallback,
  onAddress,
}: {
  chain: LiveEvmSourceId;
  cap: number;
  evmAddress: string | null;
  fallback: boolean;
  disabled?: boolean;
  showRevoke?: boolean;
  compact?: boolean;
  onCap: (n: number) => void;
  onFallback: (v: boolean) => void;
  onAddress: (addr: string | null) => void;
}) {
  const evm = useAccount();
  const { connectAsync, connectors, isPending, error: connectError } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChainAsync, isPending: switching } = useSwitchChain();
  const { writeContractAsync, isPending: writing } = useWriteContract();
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<"approve" | "revoke" | null>(null);
  const wanted = EVM_CHAIN_ID[chain];
  const token = chainById(chain)?.usdc;
  const owner = evm.address ?? (evmAddress && isAddress(evmAddress) ? evmAddress : null);
  const src = useEvmSource(chain, owner);
  const spender = src.data?.spender ?? null;
  const decimals = src.data?.decimals ?? token?.decimals ?? 6;
  const onRightChain = evm.chainId === wanted;
  const low = (src.data?.usdc ?? 0) < 1;

  // A reconnecting injected wallet already has evm.address, but the draft only
  // records it on an explicit Connect click — which the trader never sees.
  useEffect(() => {
    if (!evm.address) return;
    if (evmAddress && evm.address.toLowerCase() === evmAddress.toLowerCase()) return;
    onAddress(evm.address);
  }, [evm.address, evmAddress, onAddress]);

  const connect = async () => {
    setErr(null);
    try {
      const connector = connectors.find((c) => c.id === "injected") ?? connectors[0];
      if (!connector) throw new Error("No injected EVM wallet found. Install or unlock MetaMask, Rabby, Coinbase Wallet or Brave, then try again.");
      const res = await connectAsync({ connector, chainId: wanted });
      const addr = res.accounts[0];
      if (addr) onAddress(addr);
    } catch (e) {
      setErr((e as Error).message.slice(0, 220));
    }
  };

  const ensureChain = async () => {
    if (evm.chainId !== wanted) await switchChainAsync({ chainId: wanted });
  };

  const sendApprove = async (amount: bigint, kind: "approve" | "revoke") => {
    if (!evm.address || !token || !spender) throw new Error("Connect an EVM wallet first");
    setErr(null);
    setBusy(kind);
    try {
      await ensureChain();
      const hash = await writeContractAsync({
        address: token.token as `0x${string}`,
        abi: erc20Abi,
        functionName: "approve",
        args: [spender, amount],
        chainId: wanted,
        account: evm.address,
      });
      await waitForTransactionReceipt(evmConfig, { hash, chainId: wanted });
      onAddress(evm.address);
      await qc.invalidateQueries({ queryKey: ["evm-source"] });
    } catch (e) {
      setErr((e as Error).message.slice(0, 220));
      throw e;
    } finally {
      setBusy(null);
    }
  };

  const capBase = useMemo(() => {
    try {
      return parseUnits(String(cap || 0), decimals);
    } catch {
      return 0n;
    }
  }, [cap, decimals]);

  return (
    <div className="space-y-3 rounded-[20px] bg-well px-4 py-3.5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[13px] text-muted">EVM wallet</div>
          {owner ? (
            <Addr value={owner} href={chainById(chain)?.explorerAddr?.(owner)} head={6} tail={4} />
          ) : (
            <div className="text-[13.5px]">Not connected</div>
          )}
        </div>
        {evm.isConnected ? (
          <Button size="sm" disabled={disabled} onClick={() => { disconnect(); onAddress(null); }}>Disconnect</Button>
        ) : (
          <Button size="sm" variant="primary" disabled={disabled} loading={isPending} onClick={() => void connect()}>Connect EVM wallet</Button>
        )}
      </div>
      {evm.isConnected && !onRightChain && (
        <Button size="sm" disabled={disabled || switching} onClick={() => void switchChainAsync({ chainId: wanted })}>
          Switch to {chainById(chain)?.label}
        </Button>
      )}
      {owner && (
        <dl className="grid grid-cols-3 gap-x-3 gap-y-1.5 text-[13px]">
          <div>
            <dt className="text-muted">Test USDC</dt>
            <dd className="tabular-nums">{src.data?.usdc != null ? usd(src.data.usdc) : "…"}</dd>
          </div>
          <div>
            <dt className="text-muted">Remaining allowance</dt>
            <dd className="tabular-nums">{src.data?.allowance != null ? usd(src.data.allowance) : "…"}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted">Spender</dt>
            <dd className="min-w-0">{spender ? <Addr value={spender} head={4} tail={4} /> : "…"}</dd>
          </div>
        </dl>
      )}
      {low && owner && (
        <p className="text-[12.5px] leading-[18px] text-muted">
          Need test USDC on {chainById(chain)?.label}? Get it from the{" "}
          <a href={TIDEPOOL_FAUCET} target="_blank" rel="noopener noreferrer" className="underline decoration-ink/25 underline-offset-[3px] hover:text-ink">Tidepool faucet</a>.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Allowance cap (USDC)" hint="The most the keeper may ever pull. Revoke any time with approve(0).">
          <input className={inputCls} inputMode="decimal" disabled={disabled} value={String(cap)} onChange={(e) => onCap(Number(e.target.value) || 0)} />
        </Field>
        <div className="flex items-start justify-between gap-3 rounded-2xl bg-surface px-3.5 py-3">
          <div className="min-w-0 text-[12.5px] leading-[18px] text-muted">
            If allowance or balance is too low, use the <b className="font-medium text-ink/80">shared testnet reserve</b> as a labelled fallback.
          </div>
          <Switch checked={fallback} onChange={onFallback} label="Testnet fallback" disabled={disabled} />
        </div>
      </div>
      {evm.isConnected && (
        <div className="space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button size="md" variant="primary" className="w-full sm:w-auto" disabled={disabled || !spender || cap < 1} loading={busy === "approve" || writing} onClick={() => void sendApprove(capBase, "approve").catch(() => undefined)}>
              Approve {cap} USDC
            </Button>
            {showRevoke && (
              <Button size="sm" variant="danger" className="w-full sm:w-auto" disabled={disabled || !spender} loading={busy === "revoke" || writing} onClick={() => void sendApprove(0n, "revoke").catch(() => undefined)}>
                Revoke (approve 0)
              </Button>
            )}
          </div>
          {src.data?.allowance != null && cap >= 1 && src.data.allowance + 1e-9 < cap && (
            <p className="text-[12.5px] leading-[18px] text-muted">
              Tap Approve {cap} USDC so the keeper can pull this cap. You can revoke later.
            </p>
          )}
        </div>
      )}
      {(err || connectError) && <StatusNote tone="err">{err ?? connectError?.message}</StatusNote>}
    </div>
  );
}

/** Run the approve from a setup flow step. Throws if the user rejects or no wallet is connected. */
export async function approveFundingCap(opts: {
  chain: LiveEvmSourceId;
  cap: number;
  spender: `0x${string}`;
  write: ReturnType<typeof useWriteContract>["writeContractAsync"];
  switchChain: ReturnType<typeof useSwitchChain>["switchChainAsync"];
  account: `0x${string}`;
  chainId: number;
}): Promise<string> {
  const token = chainById(opts.chain)?.usdc;
  if (!token) throw new Error("Unknown token");
  if (opts.chainId !== EVM_CHAIN_ID[opts.chain]) await opts.switchChain({ chainId: EVM_CHAIN_ID[opts.chain] });
  const hash = await opts.write({
    address: token.token as `0x${string}`,
    abi: erc20Abi,
    functionName: "approve",
    args: [opts.spender, parseUnits(String(opts.cap), token.decimals)],
    chainId: EVM_CHAIN_ID[opts.chain],
    account: opts.account,
  });
  await waitForTransactionReceipt(evmConfig, { hash, chainId: EVM_CHAIN_ID[opts.chain] });
  return hash;
}
