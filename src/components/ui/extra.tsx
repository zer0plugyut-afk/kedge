"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

/** Kite's input: a white pill with a hairline ring and the sky focus ring. */
export const inputCls =
  "h-[42px] w-full rounded-full bg-surface px-4 text-[15px] ring-1 ring-inset ring-ink/[0.09] outline-none placeholder:text-ink/30 focus:ring-[#8cc6f6] disabled:opacity-60";

/** Kite's amount well (create-vault page): grey well, #5aa8f5 ring on focus. */
export function AmountWell({ value, onChange, suffix, label, hint, max }: { value: string; onChange: (v: string) => void; suffix?: ReactNode; label: string; hint?: ReactNode; max?: () => void }) {
  return (
    <label className="block">
      <span className="text-[13px] text-muted">{label}</span>
      <div className="mt-1.5 flex min-w-0 items-center gap-2 rounded-2xl bg-well pr-2 pl-4 ring-[#5aa8f5] transition-shadow focus-within:ring-2">
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(",", "."))}
          placeholder="0.00"
          className="h-14 w-0 min-w-0 flex-1 bg-transparent text-[24px] tracking-[-0.04em] tabular-nums outline-none placeholder:text-ink/25"
        />
        {max && (
          <button type="button" onClick={max} className="cursor-pointer rounded-full bg-surface px-2.5 py-1 text-[12px] text-ink/60 ring-1 ring-inset ring-ink/[0.06] hover:text-ink">
            Max
          </button>
        )}
        {suffix}
      </div>
      {hint && <span className="mt-1.5 block text-[12px] text-muted">{hint}</span>}
    </label>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-[13px] text-muted">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint && <span className="mt-1.5 block text-[12px] text-muted">{hint}</span>}
    </label>
  );
}

/** Compact, narrow modal (Kite dialog surface, 440px). */
export function Modal({ open, onOpenChange, title, children, wide }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; children: ReactNode; wide?: boolean }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay-in fixed inset-0 z-50 bg-[rgba(12,18,28,0.28)] backdrop-blur-[6px]" />
        <Dialog.Content
          aria-describedby={undefined}
          className={`modal-in fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-48px)] w-[calc(100%-32px)] ${wide ? "max-w-[520px]" : "max-w-[460px]"} -translate-x-1/2 -translate-y-1/2 overflow-x-hidden overflow-y-auto rounded-[28px] bg-surface shadow-[0_40px_100px_-30px_rgba(10,20,40,0.45)] ring-1 ring-ink/5 outline-none`}
        >
          <div className="flex items-center justify-between px-6 pt-6">
            <Dialog.Title className="text-[21px] leading-7 tracking-[-0.04em]">{title}</Dialog.Title>
            <Dialog.Close className="grid h-8 w-8 cursor-pointer place-items-center rounded-full text-ink/50 hover:bg-ink/[0.04] hover:text-ink" aria-label="Close">
              <Icon name="x" size={18} />
            </Dialog.Close>
          </div>
          <div className="min-w-0 px-6 pt-4 pb-6">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Kite's step bar from the create-vault page: done = black, current = Kite blue, upcoming = grey. */
export function Stepper({ steps, at, onPick }: { steps: readonly string[]; at: number; onPick?: (i: number) => void }) {
  return (
    <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="Steps">
      {steps.map((label, i) => (
        <li key={label}>
          <button
            type="button"
            disabled={i > at || !onPick}
            onClick={() => onPick?.(i)}
            aria-current={i === at ? "step" : undefined}
            className="group block w-full cursor-pointer text-left disabled:cursor-default"
          >
            <span className={`block h-1 rounded-full transition-colors ${i < at ? "bg-ink" : i === at ? "bg-[#8cc6f6]" : "bg-ink/[0.08]"}`} />
            <span className={`mt-2 block truncate text-[12px] tracking-[-0.01em] ${i === at ? "text-ink" : i < at ? "text-ink/55 group-hover:text-ink" : "text-ink/30"}`}>{label}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

export type LiveState = "wait" | "now" | "done" | "fail";
/** Kite's live progress list (ai-planner / swap tracker): pulsing blue now, green done, rose on failure. */
export function LiveSteps({ steps }: { steps: { label: string; state: LiveState; detail?: ReactNode }[] }) {
  return (
    <ol className="space-y-2" aria-live="polite">
      {steps.map((s) => (
        <li key={s.label} className={`flex items-start gap-2.5 text-[13px] leading-[18px] ${s.state === "wait" ? "text-ink/35" : "text-ink"}`}>
          <span
            className={`mt-px grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full ${
              s.state === "done" ? "bg-[#05a800] text-white" : s.state === "now" ? "animate-pulse bg-[#8cc6f6]" : s.state === "fail" ? "bg-rose-500 text-white" : "bg-ink/[0.08]"
            }`}
          >
            {s.state === "done" && <Icon name="check" size={11} />}
            {s.state === "fail" && <Icon name="x" size={11} />}
          </span>
          <span className="min-w-0">
            {s.label}
            {s.detail && <span className="block text-[12px] text-muted">{s.detail}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Kite's progress bars used for a proposal's life: done black→green, live pulsing blue. */
export function ProgressBars({ stages }: { stages: { label: string; state: LiveState }[] }) {
  return (
    <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }} aria-label="Progress">
      {stages.map((s) => (
        <li key={s.label} className="min-w-0">
          <div className={`h-1.5 rounded-full ${s.state === "done" ? "bg-[#05a800]" : s.state === "now" ? "animate-pulse bg-[#8cc6f6]" : s.state === "fail" ? "bg-[#d33]" : "bg-ink/10"}`} />
          <div className={`mt-1.5 truncate text-[12px] ${s.state === "wait" ? "text-muted" : "text-ink"}`}>{s.label}</div>
        </li>
      ))}
    </ol>
  );
}

/** Kite dropdown: Radix menu with the shell's rounded white sheet. */
export function Dropdown({ trigger, children, align = "start" }: { trigger: ReactNode; children: ReactNode; align?: "start" | "end" }) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align={align} sideOffset={8} className="z-50 max-h-[60vh] min-w-[240px] overflow-y-auto rounded-2xl bg-surface p-1.5 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.25)] ring-1 ring-ink/5 outline-none">
          {children}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
export function DropItem({ icon, children, onSelect, right }: { icon?: IconName; children: ReactNode; onSelect: () => void; right?: ReactNode }) {
  return (
    <Menu.Item onSelect={onSelect} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-[14px] outline-none data-[highlighted]:bg-well">
      {icon && <Icon name={icon} size={17} className="text-ink/55" />}
      <span className="min-w-0 flex-1">{children}</span>
      {right}
    </Menu.Item>
  );
}
export const DropSep = () => <Menu.Separator className="my-1 h-px bg-ink/[0.06]" />;
export const DropLabel = ({ children }: { children: ReactNode }) => <div className="px-3 pt-1.5 pb-1 text-[12px] text-muted">{children}</div>;
