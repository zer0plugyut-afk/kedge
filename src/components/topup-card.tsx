"use client";

import { time } from "@/lib/format";
import type { TopUp } from "@/lib/types";
import { Pill, StepsReceipt } from "./kit";

/** A top-up with its four hops and every receipt. */
export function TopUpCard({ t }: { t: TopUp }) {
  return (
    <div className="rounded-2xl bg-well px-4 py-3.5">
      <div className="mb-2.5 flex items-center gap-2 text-[13px]">
        <span className="tabular-nums">{t.amount.toFixed(2)} USDC → dUSDT</span>
        <Pill tone={t.status === "done" ? "up" : t.status === "failed" ? "down" : "sky"}>{t.status === "running" ? "in flight" : t.status}</Pill>
        {t.confidential ? <Pill tone="neutral" icon="lock">Confidential</Pill> : null}
        <span className="ml-auto text-[12px] text-muted">{time(t.started_at)}</span>
      </div>
      <StepsReceipt steps={t.steps} />
    </div>
  );
}
