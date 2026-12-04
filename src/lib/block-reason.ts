/** Plain-language labels and explanations for a blocked top-up, derived from the engine / keeper reason strings. */

export type BlockKind = "paused" | "in_flight" | "cooldown" | "daily_cap" | "insufficient_funds" | "no_delegate" | "no_account" | "other";

export type BlockExplain = {
  kind: BlockKind;
  /** Short badge text, never truncated. */
  label: string;
  /** One-line summary for the collapsed row. */
  summary: string;
  /** Full explanation for the expanded "Why it was blocked" line. */
  why: string;
};

const DAY_MS = 86_400_000;

export function money(n: number): string {
  const digits = Number.isInteger(n) ? 0 : 2;
  return `US$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: 2 })}`;
}

/** When enough of the daily cap will have aged out for another top-up (`need` USD, default US$1 — the engine's minimum). */
export function dailyCapResumesAt(cap: number, window: { amount: number; startedAt: number }[], need = 1): number | null {
  const rows = [...window].sort((a, b) => a.startedAt - b.startedAt);
  let spent = rows.reduce((s, x) => s + x.amount, 0);
  if (cap - spent >= need) return null;
  for (const x of rows) {
    spent -= x.amount;
    if (cap - spent >= need) return x.startedAt + DAY_MS;
  }
  return null;
}

export function dailyCapFromReasons(reasons: string[] | undefined): { spent: number; cap: number } | null {
  if (!reasons) return null;
  for (let i = reasons.length - 1; i >= 0; i--) {
    const m = reasons[i].match(/^Daily cap reached \(([\d.]+) of ([\d.]+) in 24 h\)\.?$/);
    if (m) return { spent: Number(m[1]), cap: Number(m[2]) };
  }
  return null;
}

function intendedAmount(reasons: string[]): number | null {
  for (const r of reasons) {
    const sized = r.match(/^Sized ([\d.]+) to /);
    if (sized) return Number(sized[1]);
    const cut = r.match(/^Cut to ([\d.]+):/);
    if (cut) return Number(cut[1]);
    const capped = r.match(/capped at the per-top-up limit ([\d.]+)/);
    if (capped) return Number(capped[1]);
    const needs = r.match(/^Needs ([\d.]+) to /);
    if (needs) return Number(needs[1]);
  }
  return null;
}

function formatWhen(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function explainBlock(reasons: string[], opts?: { freesAt?: number | null }): BlockExplain {
  const intended = intendedAmount(reasons);
  for (let i = reasons.length - 1; i >= 0; i--) {
    const r = reasons[i];

    if (r === "The guard is paused.") {
      return {
        kind: "paused",
        label: "Blocked: guard paused",
        summary: "The guard is paused, so no top-up was sent.",
        why: "The guard is paused, so no top-up was sent. Turn it back on in Guard to let top-ups resume.",
      };
    }

    if (r === "A top-up is already on its way.") {
      return {
        kind: "in_flight",
        label: "Blocked: already in progress",
        summary: "A top-up is already on its way, so another one was not sent.",
        why: "A top-up is already on its way, so another one was not sent.",
      };
    }

    const cool = r.match(/^Cooldown: the last top-up was under (\d+) min ago\.?$/);
    if (cool) {
      const mins = cool[1];
      const summary = `The last top-up was less than ${mins} minutes ago, so this one was not sent.`;
      return {
        kind: "cooldown",
        label: "Blocked: cooldown",
        summary,
        why: `${summary} Top-ups have to wait that long between sends.`,
      };
    }

    const cap = r.match(/^Daily cap reached \(([\d.]+) of ([\d.]+) in 24 h\)\.?$/);
    if (cap) {
      const spent = Number(cap[1]);
      const daily = Number(cap[2]);
      const summary = `Your daily top-up limit of ${money(daily)} is used up (${money(spent)} in the last 24 hours).`;
      let why = `Your daily top-up limit is ${money(daily)}. ${money(spent)} was already used in the last 24 hours, so ${intended != null ? `this ${money(intended)} top-up` : "this top-up"} was not sent.`;
      if (opts?.freesAt) {
        const when = formatWhen(opts.freesAt);
        why += opts.freesAt > Date.now()
          ? ` A top-up can be sent again after ${when}, when earlier top-ups drop out of the last 24 hours.`
          : ` Room in that limit started to free up at ${when}, as earlier top-ups dropped out of the last 24 hours.`;
      } else {
        why += " It frees up as earlier top-ups pass 24 hours.";
      }
      return { kind: "daily_cap", label: "Blocked: daily limit used", summary, why };
    }

    const reserve = r.match(/^The reserve holds ([\d.]+), less than the ([\d.]+) needed\.?$/);
    if (reserve) {
      const have = Number(reserve[1]);
      const need = Number(reserve[2]);
      const summary = `Available funds are ${money(have)}, less than the ${money(need)} needed.`;
      return {
        kind: "insufficient_funds",
        label: "Blocked: not enough funds",
        summary,
        why: `${summary} This top-up was not sent.`,
      };
    }

    if (r.includes("isn't this account's delegate")) {
      return {
        kind: "no_delegate",
        label: "Blocked: no deposit permission",
        summary: "Kedge is not this account's delegate, so it cannot deposit.",
        why: "Kedge is not this account's delegate, so it cannot deposit. Set the delegate in Guard.",
      };
    }

    if (r === "This wallet has no Velocity account yet.") {
      return {
        kind: "no_account",
        label: "Blocked: no trading account",
        summary: "This wallet does not have a Velocity trading account yet.",
        why: "This wallet does not have a Velocity trading account yet, so a top-up could not be deposited.",
      };
    }
  }

  const last = reasons[reasons.length - 1] ?? "This top-up was not sent.";
  return { kind: "other", label: "Blocked", summary: last, why: last };
}
