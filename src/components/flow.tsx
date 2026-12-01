"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { LiveSteps, type LiveState } from "./ui/extra";
import { Button, StatusNote } from "./ui/ui";

export type Step<C> = { label: string; hint?: string; run: (ctx: C) => Promise<Partial<C> | void> };

const errMsg = (e: unknown) => {
  const m = (e as Error)?.message ?? String(e);
  if (/reject|denied|cancel/i.test(m)) return "You cancelled the request in your wallet.";
  return m.length > 260 ? `${m.slice(0, 260)}…` : m;
};

/**
 * FHE Safe's stepped runner: steps run one after another as a live progress list; a failed step can be retried
 * without redoing the ones that finished. `detail` lets a step show its receipt (tx links) once it completes.
 */
export function useFlow<C extends object>(steps: Step<C>[], init: () => C) {
  const [states, setStates] = useState<LiveState[]>(() => steps.map(() => "wait"));
  const [details, setDetails] = useState<(ReactNode | undefined)[]>(() => steps.map(() => undefined));
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const ctx = useRef<C | null>(null);
  const done = states.length > 0 && states.every((s) => s === "done");
  const started = states.some((s) => s !== "wait");

  const start = useCallback(async () => {
    if (!ctx.current) ctx.current = init();
    setRunning(true);
    setError(null);
    const next = [...states];
    for (let i = 0; i < steps.length; i++) {
      if (next[i] === "done") continue;
      next[i] = "now";
      setStates([...next]);
      try {
        const patch = await steps[i].run(ctx.current);
        if (patch) ctx.current = { ...ctx.current, ...patch };
        const d = (patch as { detail?: ReactNode } | void)?.detail;
        if (d) setDetails((xs) => xs.map((x, j) => (j === i ? d : x)));
        next[i] = "done";
        setStates([...next]);
      } catch (e) {
        next[i] = "fail";
        setStates([...next]);
        setError(errMsg(e));
        setRunning(false);
        return;
      }
    }
    setRunning(false);
  }, [states, steps, init]);

  const reset = () => {
    ctx.current = null;
    setStates(steps.map(() => "wait"));
    setDetails(steps.map(() => undefined));
    setError(null);
  };

  const view = (
    <div className="space-y-3">
      <div className="rounded-2xl bg-well px-4 py-3.5">
        <LiveSteps steps={steps.map((s, i) => ({ label: s.label, state: states[i], detail: details[i] ?? s.hint }))} />
      </div>
      {error && <StatusNote tone="err">{error}</StatusNote>}
    </div>
  );
  return { start, reset, view, done, running, started, error, ctx };
}

export function FlowFooter({ flow, cta, onClose, disabled, doneText }: { flow: { start: () => void; running: boolean; done: boolean; started: boolean; error: string | null }; cta: string; onClose: () => void; disabled?: boolean; doneText?: string }) {
  if (flow.done)
    return (
      <div className="space-y-3">
        {doneText && <StatusNote tone="ok">{doneText}</StatusNote>}
        <Button variant="dark" size="lg" className="w-full" onClick={onClose}>
          Done
        </Button>
      </div>
    );
  return (
    <Button variant="primary" size="lg" className="w-full" onClick={flow.start} loading={flow.running} disabled={disabled || flow.running}>
      {flow.error ? "Try again" : flow.started ? "Continue" : cta}
    </Button>
  );
}
