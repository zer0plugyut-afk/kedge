"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "./ui/icons";

/**
 * Shadow price on the demo account: shifts the price the keeper sees (never the market) so the guard reacts for real.
 * Labelled everywhere it shows up.
 */
export function DemoShadowControl({ current }: { current: number }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const set = async (pct: number) => {
    setBusy(pct);
    setErr(null);
    try {
      await api("/api/demo/shadow", { body: { pct } });
      await qc.invalidateQueries({ queryKey: ["account"] });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="rounded-2xl bg-well px-4 py-3.5">
      <div className="flex items-center gap-2 text-[14px]">
        <Icon name="eye" size={16} className="text-sky-ink" /> Shadow price <span className="rounded-full bg-sky/25 px-2 py-0.5 text-[11px] text-sky-ink">simulated input</span>
      </div>
      <p className="mt-1 text-[12.5px] leading-[18px] text-muted">Shift the price the keeper sees on the demo account. The market doesn't move; the guard's response does, including a real testnet top-up if it triggers.</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {[0, -5, -10, -15, -20].map((p) => (
          <button
            key={p}
            type="button"
            disabled={busy !== null}
            onClick={() => void set(p)}
            className={`h-8 cursor-pointer rounded-full px-3 text-[13px] tabular-nums transition-colors disabled:opacity-50 ${current === p ? "bg-ink text-on-ink" : "bg-surface text-ink/70 ring-1 ring-inset ring-ink/[0.07] hover:text-ink"}`}
          >
            {busy === p ? "…" : p === 0 ? "Live" : `${p}%`}
          </button>
        ))}
      </div>
      {err && <p className="mt-2 text-[12px] text-down">{err}</p>}
    </div>
  );
}
