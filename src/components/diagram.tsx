import type { ReactNode } from "react";
import { Icon, type IconName } from "./ui/icons";

export type Node = { icon: IconName; title: string; sub: ReactNode; tone?: "ink" | "sky" | "tail" | "plain" };

/** A left-to-right flow of equal boxes (stacked on small screens) joined by arrow chips; labels name each hand-off. */
export function FlowDiagram({ nodes, labels = [] }: { nodes: Node[]; labels?: string[] }) {
  return (
    <ol className={`grid gap-3 md:gap-4 ${nodes.length === 4 ? "md:grid-cols-4" : "md:grid-cols-5"}`}>
      {nodes.map((n, i) => (
        <li key={n.title} className="relative flex flex-col rounded-2xl bg-surface p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-inset ring-ink/[0.07]">
          <div className="flex items-center justify-between">
            <span className={`grid h-9 w-9 place-items-center rounded-xl ${n.tone === "ink" ? "bg-ink text-on-ink" : n.tone === "sky" ? "bg-sky/30 text-sky-ink" : n.tone === "tail" ? "bg-tail/20 text-tail-ink" : "bg-well text-ink/70"}`}>
              <Icon name={n.icon} size={18} />
            </span>
            <span className="text-[11px] text-muted tabular-nums">{i + 1}</span>
          </div>
          <div className="mt-2.5 text-[14px] leading-5 tracking-[-0.015em]">{n.title}</div>
          <div className="mt-0.5 flex-1 text-[12px] leading-4 text-muted">{n.sub}</div>
          {labels[i] && <div className="mt-2.5 inline-flex self-start rounded-full bg-well px-2 py-0.5 text-[10.5px] text-ink/60">{labels[i]}</div>}
          {i < nodes.length - 1 && (
            <span className="absolute -bottom-[15px] left-1/2 z-10 grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full bg-paper ring-1 ring-ink/10 md:top-1/2 md:-right-[17px] md:bottom-auto md:left-auto md:-translate-x-0 md:-translate-y-1/2">
              <Icon name="arrow-right" size={12} className="rotate-90 text-ink/50 md:rotate-0" />
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

export function NumberedSteps({ steps }: { steps: { title: string; body: ReactNode }[] }) {
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-3">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-[13px] text-on-ink tabular-nums">{i + 1}</span>
          <div className="min-w-0 pt-0.5">
            <div className="text-[14.5px] tracking-[-0.015em]">{s.title}</div>
            <div className="mt-0.5 text-[13px] leading-[19px] text-ink/70">{s.body}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}
