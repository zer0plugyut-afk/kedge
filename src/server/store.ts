import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config";
import { DEFAULT_GUARD, type Guard, type Side } from "@/lib/risk/engine";

/** SQLite on the Railway volume: guards, paper positions, the decision log and top-up receipts. */
let db: DatabaseSync | null = null;
function open(): DatabaseSync {
  if (db) return db;
  mkdirSync(config.dataDir, { recursive: true });
  db = new DatabaseSync(path.join(config.dataDir, "kedge.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS guards (wallet TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS positions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, wallet TEXT NOT NULL, market TEXT NOT NULL, side TEXT NOT NULL,
      size REAL NOT NULL, entry REAL NOT NULL, margin REAL NOT NULL, mode TEXT NOT NULL DEFAULT 'live',
      opened_at INTEGER NOT NULL, closed_at INTEGER, close_price REAL, close_reason TEXT);
    CREATE INDEX IF NOT EXISTS positions_wallet ON positions(wallet, closed_at);
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, wallet TEXT NOT NULL, position_id INTEGER, at INTEGER NOT NULL,
      kind TEXT NOT NULL, action TEXT NOT NULL, title TEXT NOT NULL, json TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS events_wallet ON events(wallet, at DESC);
    CREATE TABLE IF NOT EXISTS topups (
      id INTEGER PRIMARY KEY AUTOINCREMENT, wallet TEXT NOT NULL, position_id INTEGER, amount REAL NOT NULL,
      status TEXT NOT NULL, steps TEXT NOT NULL, started_at INTEGER NOT NULL, finished_at INTEGER);
    CREATE TABLE IF NOT EXISTS topup_keys (topup_id INTEGER PRIMARY KEY, deposit_address TEXT NOT NULL, view_key TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS faucet (wallet TEXT NOT NULL, at INTEGER NOT NULL);
  `);
  // Older databases: add the confidential flag to receipts. The Tidepool viewKey lives in topup_keys, never in a public row.
  try { db.exec("ALTER TABLE topups ADD COLUMN confidential INTEGER NOT NULL DEFAULT 0"); } catch { /* already there */ }
  return db;
}

export type PositionRow = { id: number; wallet: string; market: string; side: Side; size: number; entry: number; margin: number; mode: "live" | "replay"; opened_at: number; closed_at: number | null; close_price: number | null; close_reason: string | null };
export type EventRow = { id: number; wallet: string; position_id: number | null; at: number; kind: string; action: string; title: string; data: Record<string, unknown> };
export type Step = { label: string; state: "wait" | "now" | "done" | "fail"; detail?: string; txs?: { label: string; url: string; hash: string }[] };
export type TopUpRow = { id: number; wallet: string; position_id: number | null; amount: number; status: "running" | "done" | "failed"; steps: Step[]; started_at: number; finished_at: number | null; confidential: number };

export const store = {
  guard(wallet: string): Guard & { saved: boolean } {
    const r = open().prepare("SELECT json FROM guards WHERE wallet = ?").get(wallet) as { json: string } | undefined;
    if (!r) return { ...DEFAULT_GUARD, saved: false };
    const parsed = JSON.parse(r.json) as Partial<Guard>;
    // Guards saved before fundingSource existed were paid from the shared reserve.
    return { ...DEFAULT_GUARD, ...parsed, fundingSource: parsed.fundingSource ?? "reserve", saved: true };
  },
  saveGuard(wallet: string, g: Guard) {
    open().prepare("INSERT INTO guards (wallet, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(wallet) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at").run(wallet, JSON.stringify(g), Date.now());
  },
  guardedWallets(): string[] {
    return (open().prepare("SELECT DISTINCT wallet FROM positions WHERE closed_at IS NULL").all() as { wallet: string }[]).map((r) => r.wallet);
  },

  openPositions(wallet?: string, mode: "live" | "replay" = "live"): PositionRow[] {
    const q = wallet ? "SELECT * FROM positions WHERE closed_at IS NULL AND mode = ? AND wallet = ? ORDER BY id" : "SELECT * FROM positions WHERE closed_at IS NULL AND mode = ? ORDER BY id";
    return (wallet ? open().prepare(q).all(mode, wallet) : open().prepare(q).all(mode)) as PositionRow[];
  },
  positions(wallet: string, limit = 50): PositionRow[] {
    return open().prepare("SELECT * FROM positions WHERE wallet = ? AND mode = 'live' ORDER BY closed_at IS NOT NULL, id DESC LIMIT ?").all(wallet, limit) as PositionRow[];
  },
  position(id: number): PositionRow | undefined {
    return open().prepare("SELECT * FROM positions WHERE id = ?").get(id) as PositionRow | undefined;
  },
  openPosition(p: Omit<PositionRow, "id" | "closed_at" | "close_price" | "close_reason" | "opened_at">): number {
    const r = open().prepare("INSERT INTO positions (wallet, market, side, size, entry, margin, mode, opened_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(p.wallet, p.market, p.side, p.size, p.entry, p.margin, p.mode, Date.now());
    return Number(r.lastInsertRowid);
  },
  closePosition(id: number, price: number, reason: string) {
    open().prepare("UPDATE positions SET closed_at = ?, close_price = ?, close_reason = ? WHERE id = ? AND closed_at IS NULL").run(Date.now(), price, reason, id);
  },
  addMargin(id: number, usd: number) {
    open().prepare("UPDATE positions SET margin = margin + ? WHERE id = ?").run(usd, id);
  },
  setEntry(id: number, entry: number) {
    open().prepare("UPDATE positions SET entry = ? WHERE id = ?").run(entry, id);
  },
  allocatedMargin(wallet: string): number {
    const r = open().prepare("SELECT COALESCE(SUM(margin), 0) AS m FROM positions WHERE wallet = ? AND closed_at IS NULL AND mode = 'live'").get(wallet) as { m: number };
    return r.m;
  },

  log(e: Omit<EventRow, "id" | "at"> & { at?: number }): number {
    const r = open().prepare("INSERT INTO events (wallet, position_id, at, kind, action, title, json) VALUES (?, ?, ?, ?, ?, ?, ?)").run(e.wallet, e.position_id, e.at ?? Date.now(), e.kind, e.action, e.title, JSON.stringify(e.data));
    return Number(r.lastInsertRowid);
  },
  events(wallet: string, limit = 100, before?: number): EventRow[] {
    const rows = (before
      ? open().prepare("SELECT * FROM events WHERE wallet = ? AND id < ? ORDER BY id DESC LIMIT ?").all(wallet, before, limit)
      : open().prepare("SELECT * FROM events WHERE wallet = ? ORDER BY id DESC LIMIT ?").all(wallet, limit)) as (Omit<EventRow, "data"> & { json: string })[];
    return rows.map(({ json, ...r }) => ({ ...r, data: JSON.parse(json) as Record<string, unknown> }));
  },
  lastEvent(positionId: number, kind: string): EventRow | undefined {
    const r = open().prepare("SELECT * FROM events WHERE position_id = ? AND kind = ? ORDER BY id DESC LIMIT 1").get(positionId, kind) as (Omit<EventRow, "data"> & { json: string }) | undefined;
    return r ? { ...r, data: JSON.parse(r.json) as Record<string, unknown> } : undefined;
  },

  startTopUp(wallet: string, positionId: number | null, amount: number, steps: Step[], confidential = false): number {
    const r = open().prepare("INSERT INTO topups (wallet, position_id, amount, status, steps, started_at, confidential) VALUES (?, ?, ?, 'running', ?, ?, ?)").run(wallet, positionId, amount, JSON.stringify(steps), Date.now(), confidential ? 1 : 0);
    return Number(r.lastInsertRowid);
  },
  updateTopUp(id: number, steps: Step[], status?: "done" | "failed") {
    if (status) open().prepare("UPDATE topups SET steps = ?, status = ?, finished_at = ? WHERE id = ?").run(JSON.stringify(steps), status, Date.now(), id);
    else open().prepare("UPDATE topups SET steps = ? WHERE id = ?").run(JSON.stringify(steps), id);
  },
  /** Server-only: the Tidepool viewKey for a confidential top-up, so its status can still be checked. Never returned by an API. */
  saveViewKey(topUpId: number, depositAddress: string, viewKey: string) {
    open().prepare("INSERT OR REPLACE INTO topup_keys (topup_id, deposit_address, view_key, at) VALUES (?, ?, ?, ?)").run(topUpId, depositAddress, viewKey, Date.now());
  },
  viewKey(depositAddress: string): string | null {
    const r = open().prepare("SELECT view_key FROM topup_keys WHERE deposit_address = ?").get(depositAddress) as { view_key: string } | undefined;
    return r?.view_key ?? null;
  },
  topUps(wallet: string, limit = 20): TopUpRow[] {
    return (open().prepare("SELECT * FROM topups WHERE wallet = ? ORDER BY id DESC LIMIT ?").all(wallet, limit) as (Omit<TopUpRow, "steps"> & { steps: string })[]).map((r) => ({ ...r, steps: JSON.parse(r.steps) as Step[] }));
  },
  recentTopUps(limit = 10): TopUpRow[] {
    return (open().prepare("SELECT * FROM topups ORDER BY id DESC LIMIT ?").all(limit) as (Omit<TopUpRow, "steps"> & { steps: string })[]).map((r) => ({ ...r, steps: JSON.parse(r.steps) as Step[] }));
  },
  spent24h(wallet: string): { spent: number; last: number | null; running: boolean; window: { amount: number; startedAt: number }[] } {
    const rows = open().prepare("SELECT amount, started_at, status FROM topups WHERE wallet = ? AND started_at > ?").all(wallet, Date.now() - 86_400_000) as { amount: number; started_at: number; status: string }[];
    const window = rows.filter((r) => r.status !== "failed").map((r) => ({ amount: r.amount, startedAt: r.started_at })).sort((a, b) => a.startedAt - b.startedAt);
    const spent = window.reduce((s, x) => s + x.amount, 0);
    const last = rows.reduce((l, r) => (l === null || r.started_at > l ? r.started_at : l), null as number | null);
    return { spent, last, running: rows.some((r) => r.status === "running"), window };
  },
  /** Non-failed top-ups that counted toward the daily cap as of `at`. */
  topUpWindow(wallet: string, at: number): { amount: number; startedAt: number }[] {
    return (open().prepare("SELECT amount, started_at FROM topups WHERE wallet = ? AND started_at > ? AND started_at <= ? AND status != 'failed' ORDER BY started_at ASC").all(wallet, at - 86_400_000, at) as { amount: number; started_at: number }[]).map((r) => ({ amount: r.amount, startedAt: r.started_at }));
  },
  failStaleTopUps() {
    open().prepare("UPDATE topups SET status = 'failed', finished_at = ? WHERE status = 'running'").run(Date.now());
  },

  /** Single-use signed-message nonces (replay protection), kept for a day. */
  useNonce(nonce: string): boolean {
    const d = open();
    d.prepare("DELETE FROM nonces WHERE at < ?").run(Date.now() - 86_400_000);
    try {
      d.prepare("INSERT INTO nonces (nonce, at) VALUES (?, ?)").run(nonce, Date.now());
      return true;
    } catch {
      return false;
    }
  },
  faucetClaims(wallet: string, sinceMs: number): number {
    return (open().prepare("SELECT COUNT(*) AS n FROM faucet WHERE wallet = ? AND at > ?").get(wallet, Date.now() - sinceMs) as { n: number }).n;
  },
  faucetTotal(sinceMs: number): number {
    return (open().prepare("SELECT COUNT(*) AS n FROM faucet WHERE at > ?").get(Date.now() - sinceMs) as { n: number }).n;
  },
  recordFaucet(wallet: string) {
    open().prepare("INSERT INTO faucet (wallet, at) VALUES (?, ?)").run(wallet, Date.now());
  },
};
