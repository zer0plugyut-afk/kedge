import "server-only";

/**
 * Read-only Velocity mainnet state via the public Data API (https://data.velocity.exchange).
 * No SDK wallet, no RPC send, no signatures. Live trading state is GET /user/{accountId}
 * (open positions + collateral). GET /user/{accountId}/positions is historical fills, not used here.
 */
const HOST = "https://data.velocity.exchange";

export const VELOCITY_MAINNET = {
  programId: "vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P",
  dataApi: HOST,
  docs: "https://docs.velocity.exchange/developers/data-api",
};

type UserPayload = {
  account?: { balance?: string; totalCollateral?: string; freeCollateral?: string; health?: string; initialMargin?: string; maintenanceMargin?: string; leverage?: string };
  positions?: { symbol: string; marketIndex: number; marginMode?: string; baseAssetAmount: string; quoteEntryAmount: string; settledPnl?: string; feesAndFunding?: string; liquidationPrice?: string }[];
};

export type VelocityMainnetPosition = {
  symbol: string;
  marketId: string;
  side: "long" | "short";
  size: number;
  entry: number;
  notional: number;
  liquidationPrice: number | null;
};

export type VelocityMainnetAccount = {
  venue: "velocity";
  authority: string;
  accountId: string;
  subAccountId: number;
  name: string | null;
  collateral: number;
  freeCollateral: number;
  maintenance: number;
  health: number;
  leverage: number | null;
  positions: VelocityMainnetPosition[];
};

const MARKET_ID: Record<string, string> = { "SOL-PERP": "SOL", "BTC-PERP": "BTC", "ETH-PERP": "ETH" };

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${HOST}${path}`, { headers: { accept: "application/json", "user-agent": "kedge-mainnet/1.0" }, cache: "no-store", signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`Velocity Data API ${res.status} on ${path}`);
  return res.json() as Promise<T>;
}

export async function velocityMainnetAccounts(authority: string): Promise<VelocityMainnetAccount[]> {
  const list = await getJson<{ success?: boolean; accounts?: { accountId: string; subAccountId: number; name?: string }[] }>(`/authority/${encodeURIComponent(authority)}/accounts`);
  const rows = list.accounts ?? [];
  if (!rows.length) return [];
  const out: VelocityMainnetAccount[] = [];
  for (const row of rows) {
    const u = await getJson<UserPayload>(`/user/${encodeURIComponent(row.accountId)}`);
    const a = u.account ?? {};
    const collateral = Number(a.totalCollateral ?? a.balance ?? 0);
    const maintenance = Number(a.maintenanceMargin ?? 0);
    const positions: VelocityMainnetPosition[] = (u.positions ?? []).flatMap((p) => {
      const size = Math.abs(Number(p.baseAssetAmount));
      if (!Number.isFinite(size) || size <= 0) return [];
      const quote = Math.abs(Number(p.quoteEntryAmount));
      const entry = size > 0 && quote > 0 ? quote / size : 0;
      const liq = Number(p.liquidationPrice);
      return [{
        symbol: p.symbol,
        marketId: MARKET_ID[p.symbol] ?? p.symbol.replace(/-PERP$/, ""),
        side: Number(p.baseAssetAmount) >= 0 ? "long" : "short",
        size,
        entry,
        notional: size * entry,
        liquidationPrice: Number.isFinite(liq) && liq > 0 ? liq : null,
      }];
    });
    out.push({
      venue: "velocity",
      authority,
      accountId: row.accountId,
      subAccountId: row.subAccountId,
      name: row.name ?? null,
      collateral,
      freeCollateral: Number(a.freeCollateral ?? 0),
      maintenance,
      health: Number(a.health ?? (collateral > 0 ? Math.max(0, 100 * (1 - maintenance / collateral)) : 0)),
      leverage: a.leverage != null ? Number(a.leverage) : null,
      positions,
    });
  }
  return out;
}
