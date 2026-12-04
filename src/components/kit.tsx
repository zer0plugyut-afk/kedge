"use client";

import { useEffect, useState, type ReactNode } from "react";
import { short } from "@/lib/format";
import type { Step, TxRef } from "@/lib/types";
import { LiveSteps } from "./ui/extra";
import { Icon, type IconName } from "./ui/icons";

/** Copy-to-clipboard icon button with a brief check. */
export function CopyButton({ value, label = "Copy", size = 14, className = "" }: { value: string; label?: string; size?: number; className?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void navigator.clipboard.writeText(value).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1200);
        });
      }}
      className={`grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full text-ink/45 transition-colors hover:bg-ink/[0.05] hover:text-ink ${className}`}
    >
      <Icon name={ok ? "check" : "copy"} size={size} />
    </button>
  );
}

export function IconLink({ href, label, icon = "external", size = 14 }: { href: string; label: string; icon?: IconName; size?: number }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" aria-label={label} title={label} className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink/45 transition-colors hover:bg-ink/[0.05] hover:text-ink">
      <Icon name={icon} size={size} />
    </a>
  );
}

/** An address or tx id, truncated with …, with copy and explorer buttons. Never overflows. */
export function Addr({ value, href, head = 4, tail = 4, className = "" }: { value: string; href?: string; head?: number; tail?: number; className?: string }) {
  return (
    <span className={`inline-flex min-w-0 max-w-full items-center gap-0.5 ${className}`}>
      <span className="truncate font-mono text-[13px]" title={value}>
        {short(value, head, tail)}
      </span>
      <CopyButton value={value} label="Copy address" />
      {href && <IconLink href={href} label="Open in explorer" />}
    </span>
  );
}

export function TxLinks({ txs }: { txs?: TxRef[] }) {
  if (!txs?.length) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1.5">
      {txs.map((t) => (
        <a key={t.hash + t.label} href={t.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11.5px] text-ink/70 ring-1 ring-inset ring-ink/[0.07] hover:text-ink">
          <span className="shrink-0">{t.label}</span>
          <span className="truncate font-mono text-ink/45">{short(t.hash, 4, 4)}</span>
          <Icon name="external" size={11} />
        </a>
      ))}
    </span>
  );
}

/** A top-up's hops with their receipts, as a live step list. */
export function StepsReceipt({ steps }: { steps: Step[] }) {
  return (
    <LiveSteps
      steps={steps.map((s) => ({
        label: s.label,
        state: s.state,
        detail: (s.detail || s.txs?.length) ? (
          <>
            {s.detail}
            <TxLinks txs={s.txs} />
          </>
        ) : undefined,
      }))}
    />
  );
}

export function Stat({ label, value, sub, tone, icon }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "up" | "down" | "warn"; icon?: IconName }) {
  const c = tone === "up" ? "text-up" : tone === "down" ? "text-down" : tone === "warn" ? "text-tail-ink" : "text-ink";
  return (
    <div className="min-w-0 rounded-2xl bg-well px-4 py-3">
      <div className="flex items-center gap-1.5 text-[12.5px] text-muted">
        {icon && <Icon name={icon} size={13} />}
        <span className="truncate">{label}</span>
      </div>
      <div className={`mt-1 truncate text-[20px] tracking-[-0.03em] tabular-nums ${c}`}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-[12px] text-muted">{sub}</div>}
    </div>
  );
}

/** Health 0–100 as a bar with the trigger and warn marks. */
export function HealthBar({ health, trigger, warn, className = "" }: { health: number; trigger: number; warn: number; className?: string }) {
  const color = health < trigger ? "bg-down" : health < warn ? "bg-tail" : "bg-up";
  return (
    <div className={`relative h-2 w-full rounded-full bg-ink/[0.07] ${className}`} role="meter" aria-valuenow={Math.round(health)} aria-valuemin={0} aria-valuemax={100} aria-label="Health">
      <div className={`h-full rounded-full transition-[width] duration-700 ${color}`} style={{ width: `${Math.max(2, Math.min(100, health))}%` }} />
      <span className="absolute top-[-3px] h-[14px] w-[2px] rounded bg-down/70" style={{ left: `${trigger}%` }} title={`Trigger ${trigger}`} />
      <span className="absolute top-[-3px] h-[14px] w-[2px] rounded bg-tail/80" style={{ left: `${warn}%` }} title={`Warn ${warn}`} />
    </div>
  );
}

export function Pill({ children, tone = "neutral", icon }: { children: ReactNode; tone?: "neutral" | "up" | "down" | "warn" | "sky" | "ink"; icon?: IconName }) {
  const t = {
    neutral: "bg-well text-ink/70",
    up: "bg-up/10 text-up",
    down: "bg-down/10 text-down",
    warn: "bg-tail/15 text-tail-ink",
    sky: "bg-sky/25 text-sky-ink",
    ink: "bg-ink text-on-ink",
  }[tone];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] leading-none ${t}`}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  );
}

export const ACTION_TONE = { hold: "up", warn: "warn", top_up: "sky", blocked: "down" } as const;
export const ACTION_LABEL = { hold: "Holding", warn: "Watching", top_up: "Topping up", blocked: "Blocked" } as const;

/** Re-renders every `ms` (for "12s ago" labels). */
export function useTick(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

export function SectionCard({ title, icon, actions, children, className = "" }: { title: ReactNode; icon?: IconName; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel min-w-0 rounded-[24px] p-5 ${className}`}>
      <div className="mb-4 flex min-h-8 items-center justify-between gap-3">
        <h2 className="flex min-w-0 items-center gap-2 text-[17px] tracking-[-0.03em]">
          {icon && <Icon name={icon} size={18} className="text-ink/55" />}
          <span className="truncate">{title}</span>
        </h2>
        {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
