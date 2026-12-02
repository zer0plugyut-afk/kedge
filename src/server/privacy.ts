import "server-only";

/** Public responses never carry a full linked EVM address: "0x1234…abcd". The owner's connected EVM wallet shows the full one. */
export const maskEvm = (a: string | null | undefined): string | null => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : null);
export const isMasked = (a: unknown): a is string => typeof a === "string" && a.includes("…");

/** Mask any evmAddress inside a logged event's data (guard snapshots and top-up receipts). */
export function maskEventData(d: Record<string, unknown>): Record<string, unknown> {
  const out = { ...d };
  if (typeof out.evmAddress === "string") out.evmAddress = maskEvm(out.evmAddress);
  const g = out.guard as Record<string, unknown> | undefined;
  if (g && typeof g === "object" && typeof g.evmAddress === "string") out.guard = { ...g, evmAddress: maskEvm(g.evmAddress) };
  return out;
}
