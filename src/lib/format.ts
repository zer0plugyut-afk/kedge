/** Formatting helpers. Times are always rendered in the viewer's own time zone. */
export const short = (s: string, head = 4, tail = 4) => (s.length <= head + tail + 1 ? s : `${s.slice(0, head)}…${s.slice(-tail)}`);

export function usd(n: number | null | undefined, digits = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  return n.toLocaleString(undefined, { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Prices from $0.00001 to $100k with sensible significant digits. */
export function price(n: number | null | undefined) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  const abs = Math.abs(n);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 3 : abs >= 0.01 ? 4 : 6;
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits })}`;
}

export const pct = (n: number | null | undefined, digits = 1, sign = false) =>
  n === null || n === undefined || !Number.isFinite(n) ? "–" : `${sign && n > 0 ? "+" : ""}${n.toFixed(digits)}%`;

export const num = (n: number | null | undefined, digits = 2) =>
  n === null || n === undefined || !Number.isFinite(n) ? "–" : n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const compactUsd = (n: number | null | undefined) =>
  n === null || n === undefined || !Number.isFinite(n) ? "–" : `$${Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n)}`;

export function time(ms: number) {
  return new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
export function clock(ms: number) {
  return new Date(ms).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
export function ago(ms: number) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
export const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const solTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const solAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
export const nearAddr = (a: string) => `https://testnet.nearblocks.io/address/${a}`;

/** Plain words for Phoenix risk states (the API returns camelCase codes such as `zeroCollateralNoPositions`). */
const RISK_WORDS: Record<string, string> = { healthy: "Healthy", zeroCollateralNoPositions: "No positions", unhealthy: "At risk", liquidatable: "Can be liquidated", bankrupt: "Bankrupt" };
export function riskLabel(state: string): string {
  if (RISK_WORDS[state]) return RISK_WORDS[state];
  const words = state.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : "Unknown";
}
