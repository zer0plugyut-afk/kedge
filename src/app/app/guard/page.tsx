"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useOpenModal } from "@/components/app-shell";
import { FlowFooter, useFlow, type Step } from "@/components/flow";
import { Addr, Pill, SectionCard, TxLinks } from "@/components/kit";
import { PageHead } from "@/components/page-head";
import { DemoShadowControl } from "@/components/shadow-control";
import { FundingSourceFields, type FundingDraft } from "@/components/funding-source";
import { Field, Modal, inputCls } from "@/components/ui/extra";
import { Icon } from "@/components/ui/icons";
import { Button, StatusNote, Switch } from "@/components/ui/ui";
import { VelocityLink } from "@/components/venue-mark";
import { useViewed } from "@/components/viewed";
import { api, useAccount, useStatus } from "@/lib/api";
import { nearAddr, solAddr, usd } from "@/lib/format";
import { useKedgeWallet } from "@/lib/solana-client";
import { chainById } from "@/lib/chains";
import type { Account, Guard, Status } from "@/lib/types";

export default function GuardPage() {
  const { wallet, isDemo } = useViewed();
  const acct = useAccount(wallet);
  const status = useStatus();
  const a = acct.data;
  return (
    <>
      <PageHead title="Guard" sub="Who can do what to your Velocity account, and the limits the keeper works within." />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <InfoCard icon="wallet" title="Wallet (owner)" body={wallet ? <Addr value={wallet} href={solAddr(wallet)} /> : "–"} note="Only this key can withdraw or trade." />
        <InfoCard icon="stack" title="Velocity account" body={a?.velocity.exists ? <Addr value={a.velocity.user} href={solAddr(a.velocity.user)} /> : "Not created"} note={a?.velocity.exists ? `${usd(a.velocity.collateral)} dUSDT collateral` : "Set up guard creates it"} />
        <InfoCard
          icon="robot"
          title="Delegate"
          body={a?.velocity.delegate ? <Addr value={a.velocity.delegate} href={solAddr(a.velocity.delegate)} /> : "None"}
          note={a?.delegateOk ? <Pill tone="up" icon="check">Kedge keeper · deposit-only</Pill> : a?.velocity.delegate ? <Pill tone="warn">Not Kedge's keeper</Pill> : <Pill tone="neutral">Kedge can't act</Pill>}
        />
        <InfoCard icon="bridge" title="Source of top-ups" body={a ? (a.guard.fundingSource === "wallet" ? `Your ${chainById(a.guard.sourceChain)?.short ?? a.guard.sourceChain} wallet` : "Shared testnet reserve") : "–"} note={<SourceNote a={a} status={status.data} />} />
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <SectionCard title="Limits" icon="sliders" actions={a?.guard.saved ? <Pill tone="up">saved</Pill> : <Pill>defaults</Pill>}>
          {a ? <GuardForm a={a} readOnly={isDemo} /> : <div className="h-40 animate-pulse rounded-2xl bg-ink/[0.03]" />}
        </SectionCard>
        <div className="space-y-5">
          {isDemo && a ? <DemoShadowControl current={a.guard.shadowPct} /> : null}
          {!isDemo && a && <AccessCard a={a} />}
          <SectionCard title="What the keeper can't do" icon="lock">
            <ul className="space-y-2 text-[13px] leading-[19px] text-ink/75">
              <li className="flex gap-2"><Icon name="x-circle" size={16} className="mt-0.5 text-down" />Withdraw. The Velocity program checks the signer is the account's authority; a delegate is refused.</li>
              <li className="flex gap-2"><Icon name="x-circle" size={16} className="mt-0.5 text-down" />Spend more than your per-top-up limit or daily cap. The keeper enforces both before it asks Tidepool for a quote.</li>
              <li className="flex gap-2"><Icon name="x-circle" size={16} className="mt-0.5 text-down" />Keep access after you revoke. Removing the delegate takes one transaction from your wallet.</li>
            </ul>
            {status.data && (
              <div className="mt-3 rounded-2xl bg-well px-3.5 py-2.5 text-[12.5px] leading-[18px] text-muted">
                Proof: the keeper tried to withdraw from the demo account and the program refused it (ConstraintHasOne).
                <TxLinks txs={[{ label: "Refused withdraw", url: `https://explorer.solana.com/tx/${status.data.velocity.refusedWithdrawTx}?cluster=devnet`, hash: status.data.velocity.refusedWithdrawTx }]} />
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    </>
  );
}

function SourceNote({ a, status }: { a?: Account; status?: Status }) {
  const t = status?.treasury;
  const g = a?.guard;
  if (g?.fundingSource === "solana") return <span>Your Solana wallet: capped dUSDT allowance (up to {g.solanaCap}) straight into Velocity</span>;
  if (g?.fundingSource === "wallet" && g.evmAddress) {
    return (
      <span>
        Capped allowance from <Addr value={g.evmAddress} href={g.evmAddress.includes("…") ? undefined : chainById(g.sourceChain)?.explorerAddr?.(g.evmAddress)} head={6} tail={4} />
        {g.fallbackToReserve ? " · shared reserve is the labelled testnet fallback" : ""}
        {g.confidential ? " · confidential mode on" : ""}
      </span>
    );
  }
  const id = g?.sourceChain;
  const row = t?.sources?.find((s) => s.id === id);
  if (!row) return t ? `${usd(t.reserveUsdc)} test USDC in the shared testnet reserve` : "–";
  const href = row.address && id === "near-testnet" ? nearAddr(row.address) : undefined;
  return (
    <span>
      Shared testnet reserve: {row.live ? `${usd(row.usdc)} test USDC` : "not funded on this deployment"} on {row.label}
      {row.address ? <> · <Addr value={row.address} href={href} head={6} tail={4} /></> : null}
    </span>
  );
}

function InfoCard({ icon, title, body, note }: { icon: Parameters<typeof Icon>[0]["name"]; title: string; body: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="panel min-w-0 rounded-[20px] p-4">
      <div className="mb-2 flex items-center gap-2 text-[13px] text-muted">
        <Icon name={icon} size={16} /> {title}
      </div>
      <div className="min-w-0 text-[15px]">{body}</div>
      {note && <div className="mt-1.5 text-[12.5px] text-muted">{note}</div>}
    </div>
  );
}

const FIELDS: { k: keyof Guard; label: string; hint: string; scale?: number }[] = [
  { k: "triggerHealth", label: "Trigger health", hint: "Top up below this (0 = liquidation)" },
  { k: "targetHealth", label: "Target health", hint: "Size each top-up to get back here" },
  { k: "warnHealth", label: "Warn health", hint: "Log a warning below this" },
  { k: "maxLiqProbability", label: "Odds limit (%)", hint: "…or when liquidation odds pass this", scale: 100 },
  { k: "horizonMin", label: "Horizon (min)", hint: "Window for the odds" },
  { k: "maxTopUp", label: "Max top-up (USDC)", hint: "Per top-up, at most 50" },
  { k: "dailyCap", label: "Daily cap (USDC)", hint: "Rolling 24 h, at most 200" },
  { k: "cooldownMin", label: "Cooldown (min)", hint: "Between top-ups" },
];

function GuardForm({ a, readOnly }: { a: Account; readOnly: boolean }) {
  const qc = useQueryClient();
  const { wallet, signAction, signAndSend } = useKedgeWallet();
  const [v, setV] = useState<Record<string, string>>({});
  const [enabled, setEnabled] = useState(a.guard.enabled);
  const [shadow, setShadow] = useState(String(a.guard.shadowPct));
  const [funding, setFunding] = useState<FundingDraft>({
    fundingSource: a.guard.fundingSource ?? "wallet",
    fallbackToReserve: a.guard.fallbackToReserve !== false,
    sourceChain: a.guard.sourceChain,
    evmAddress: a.guard.evmAddress ?? null,
    evmAllowanceCap: a.guard.evmAllowanceCap || 50,
    confidential: a.guard.confidential === true,
    solanaCap: a.guard.solanaCap || 50,
  });
  useEffect(() => {
    setV(Object.fromEntries(FIELDS.map((f) => [f.k, String(Number(a.guard[f.k]) * (f.scale ?? 1))])));
    setEnabled(a.guard.enabled);
    setShadow(String(a.guard.shadowPct));
    setFunding({
      fundingSource: a.guard.fundingSource ?? "wallet",
      fallbackToReserve: a.guard.fallbackToReserve !== false,
      sourceChain: a.guard.sourceChain,
      evmAddress: a.guard.evmAddress ?? null,
      evmAllowanceCap: a.guard.evmAllowanceCap || 50,
      confidential: a.guard.confidential === true,
      solanaCap: a.guard.solanaCap || 50,
    });
  }, [a.guard]);
  const guard = useMemo<Guard>(() => ({
    ...a.guard,
    ...Object.fromEntries(FIELDS.map((f) => [f.k, Number(v[f.k]) / (f.scale ?? 1)])),
    enabled,
    shadowPct: Number(shadow) || 0,
    sourceChain: funding.sourceChain,
    fundingSource: funding.fundingSource,
    fallbackToReserve: funding.fallbackToReserve,
    evmAddress: funding.evmAddress,
    evmAllowanceCap: funding.evmAllowanceCap,
    confidential: funding.confidential,
    solanaCap: funding.solanaCap,
  }), [a.guard, v, enabled, shadow, funding]);
  const steps = useMemo<Step<object>[]>(() => [...(guard.fundingSource === "solana" && (a.guard.fundingSource !== "solana" || a.guard.solanaCap !== guard.solanaCap) ? [{ label: `Approve up to ${guard.solanaCap} dUSDT from your Solana wallet (SPL Approve)`, run: async () => { await signAndSend("allowance", () => api("/api/tx/allowance", { body: { wallet, cap: guard.solanaCap } })); } }] : []), { label: "Sign the new limits (free message)", run: async () => { const { saved: _s, ...g } = guard as Guard & { saved?: boolean }; await signAction("save-guard", g, "/api/guard"); await qc.invalidateQueries({ queryKey: ["account"] }); } }], [guard, signAction, signAndSend, wallet, a.guard, qc]);
  const flow = useFlow(steps, () => ({}));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl bg-well px-4 py-3">
        <div>
          <div className="text-[14px]">Guard {enabled ? "on" : "paused"}</div>
          <div className="text-[12px] text-muted">Paused: the keeper still checks and logs, but never tops up.</div>
        </div>
        <Switch checked={enabled} onChange={setEnabled} label="Guard on" disabled={readOnly} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {FIELDS.map((f) => (
          <Field key={f.k} label={f.label} hint={f.hint}>
            <input className={inputCls} inputMode="decimal" value={v[f.k] ?? ""} disabled={readOnly} onChange={(e) => setV({ ...v, [f.k]: e.target.value })} />
          </Field>
        ))}
      </div>
      {!readOnly && (
        <Field label="Shadow price (%)" hint="Simulation: shift the price the keeper sees, e.g. -12 to rehearse a dump. 0 = live. Labelled everywhere.">
          <input className={inputCls} inputMode="decimal" value={shadow} onChange={(e) => setShadow(e.target.value)} />
        </Field>
      )}
      <FundingSourceFields value={funding} onChange={setFunding} disabled={readOnly} showRevoke={!readOnly} />
      {readOnly ? <StatusNote tone="warn">These are the demo account's limits. Connect a wallet to set your own.</StatusNote> : (
        <>
          {flow.started && flow.view}
          <FlowFooter flow={{ ...flow, start: () => { if (flow.done) flow.reset(); void flow.start(); } }} cta="Save limits" onClose={() => flow.reset()} doneText="Saved. The keeper uses them from its next check." />
        </>
      )}
    </div>
  );
}

/** Deposit more and revoke: each one wallet-signed transaction. */
function AccessCard({ a }: { a: Account }) {
  const open = useOpenModal();
  const qc = useQueryClient();
  const { wallet, signAndSend } = useKedgeWallet();
  const [modal, setModal] = useState<"revoke" | "deposit" | null>(null);
  const [amount, setAmount] = useState("200");
  const steps = useMemo<Step<object>[]>(
    () =>
      modal === "revoke"
        ? [{ label: "Remove Kedge as delegate", hint: "One transaction in your wallet", run: async () => { const r = await signAndSend("revoke", () => api("/api/tx/delegate", { body: { wallet, revoke: true } })); await qc.invalidateQueries({ queryKey: ["account"] }); return { detail: <TxLinks txs={[{ label: "Solana tx", url: r.url, hash: r.sig }]} /> }; } },
          ...(a.guard.fundingSource === "solana" ? [{ label: "Revoke the Solana wallet allowance (SPL Revoke)", hint: "One transaction in your wallet", run: async () => { const r = await signAndSend("allowance-revoke", () => api("/api/tx/allowance", { body: { wallet, revoke: true } })); return { detail: <TxLinks txs={[{ label: "SPL Revoke", url: r.url, hash: r.sig }]} /> }; } }] : [])]
        : [{ label: `Deposit ${amount} dUSDT`, hint: "Mints from the devnet faucet first if your wallet is short", run: async () => { const r = await signAndSend("deposit", () => api("/api/tx/deposit", { body: { wallet, amount: Number(amount) } })); await qc.invalidateQueries({ queryKey: ["account"] }); return { detail: <TxLinks txs={[{ label: "Solana tx", url: r.url, hash: r.sig }]} /> }; } }],
    [modal, amount, wallet, signAndSend, qc, a.guard.fundingSource],
  );
  const flow = useFlow(steps, () => ({}));
  const close = () => { setModal(null); flow.reset(); };
  if (!a.velocity.exists)
    return (
      <SectionCard title="Access" icon="key">
        <p className="mb-3 text-[13.5px] text-muted">No Velocity account yet.</p>
        <Button variant="primary" icon="shield" onClick={() => open("setup")}>Set up guard</Button>
      </SectionCard>
    );
  return (
    <SectionCard title="Access" icon="key">
      <div className="grid grid-cols-2 gap-2">
        <Button icon="plus" onClick={() => setModal("deposit")}>Deposit</Button>
        {a.delegateOk ? <Button variant="danger" icon="x-circle" onClick={() => setModal("revoke")}>Revoke</Button> : <Button variant="primary" icon="shield" onClick={() => open("setup")}>Add delegate</Button>}
      </div>
      <Modal open={modal !== null} onOpenChange={(o) => !o && close()} title={modal === "revoke" ? "Revoke Kedge" : "Deposit dUSDT"} size="sm">
        <div className="space-y-4">
          {modal === "revoke" ? (
            <p className="text-[13.5px] leading-5 text-muted">Sets your Velocity account's delegate back to none. From the next block Kedge can't deposit into it; your positions and collateral stay exactly as they are.</p>
          ) : (
            <Field label="Amount (dUSDT)"><input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          )}
          {flow.view}
          <FlowFooter flow={flow} cta={modal === "revoke" ? "Revoke" : "Deposit"} onClose={close} doneText={modal === "revoke" ? "Delegate removed." : "Deposited."} />
        </div>
      </Modal>
    </SectionCard>
  );
}
