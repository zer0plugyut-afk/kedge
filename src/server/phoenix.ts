import "server-only";
import { prices } from "./coingecko";
import { shared } from "./global";

/** Phoenix perps (mainnet, read-only). Kedge never signs anything for Phoenix; it reads public endpoints. */
const API = "https://perp-api.phoenix.trade";

type Ui = { ui: string };
type RawMarket = {
  symbol: string;
  marketStatus: string;
  metadata: { name: string; coinGeckoId: string | null; logoUri?: string };
  leverageTiers: { maxLeverage: number }[];
  riskFactors: { maintenanceBps: number };
  fundingIntervalSeconds: number;
};
export type PhoenixSpec = { symbol: string; name: string; coingeckoId: string | null; maxLeverage: number; maintenanceRatio: number; fundingIntervalSeconds: number };

const specCache = shared("phoenix-specs", () => ({ v: null as { at: number; value: Promise<Map<string, PhoenixSpec>> } | null }));

/** Live market specs. Maintenance margin ratio = (maintenanceBps / 10,000) × initial margin, initial = 1 / max leverage. */
export function phoenixSpecs(): Promise<Map<string, PhoenixSpec>> {
  const specs = specCache.v;
  if (specs && Date.now() - specs.at < 3_600_000) return specs.value;
  const value = fetch(`${API}/v1/view/exchange/markets`, { cache: "no-store", signal: AbortSignal.timeout(10_000) })
    .then((r) => {
      if (!r.ok) throw new Error(`Phoenix markets ${r.status}`);
      return r.json() as Promise<RawMarket[]>;
    })
    .then((rows) => new Map(rows.filter((m) => m.marketStatus === "active").map((m) => {
      const maxLeverage = m.leverageTiers[0]?.maxLeverage ?? 1;
      return [m.symbol, { symbol: m.symbol, name: m.metadata.name, coingeckoId: m.metadata.coinGeckoId, maxLeverage, maintenanceRatio: m.riskFactors.maintenanceBps / 10_000 / maxLeverage, fundingIntervalSeconds: m.fundingIntervalSeconds }];
    })));
  specCache.v = { at: Date.now(), value };
  value.catch(() => (specCache.v = null));
  return value;
}

type RawPosition = { symbol: string; basePositionLots: string; entryPriceUsd: string };
type RawPosMargin = { positionValue: Ui; maintenanceMargin: Ui; liquidationPrice: Ui };
type RawSub = {
  subaccountIndex: number;
  positions?: RawPosition[];
  margin?: { portfolioValue: Ui; maintenanceMargin: Ui; initialMargin: Ui; unrealizedPnl: Ui; riskState: string; riskTier: string; positions: Record<string, RawPosMargin> };
};

export type PhoenixPosition = {
  symbol: string;
  name: string;
  side: "long" | "short";
  notional: number;
  entry: number;
  liquidationPrice: number | null;
  maintenance: number;
  coingeckoId: string | null;
  coingeckoPrice: number | null;
  distancePct: number | null;
};
export type PhoenixAccount = { authority: string; subaccount: number; equity: number; maintenance: number; unrealizedPnl: number; health: number; riskState: string; riskTier: string; positions: PhoenixPosition[] };

/** One trader's live state from `/v1/trader/state/{authority}`, with each market priced by CoinGecko. */
export async function phoenixTrader(authority: string): Promise<PhoenixAccount[]> {
  const res = await fetch(`${API}/v1/trader/state/${encodeURIComponent(authority)}`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Phoenix returned ${res.status}`);
  const body = (await res.json()) as { snapshot?: { subaccounts: RawSub[] } };
  const subs = body.snapshot?.subaccounts ?? [];
  const spec = await phoenixSpecs();
  const ids = new Set<string>();
  for (const s of subs) for (const p of s.positions ?? []) { const id = spec.get(p.symbol)?.coingeckoId; if (id) ids.add(id); }
  const cg = ids.size ? await prices([...ids]).catch(() => ({}) as Record<string, { usd: number }>) : {};
  return subs.filter((s) => s.margin).map((s) => {
    const m = s.margin!;
    const equity = Number(m.portfolioValue.ui), maintenance = Number(m.maintenanceMargin.ui);
    const positions = (s.positions ?? []).map((p): PhoenixPosition => {
      const pm = m.positions[p.symbol];
      const sp = spec.get(p.symbol);
      const liq = pm ? Number(pm.liquidationPrice.ui) : NaN;
      // Phoenix quotes some memecoins per 1,000 or 1,000,000 tokens (kBONK, 1MPEPE); CoinGecko quotes one token.
      const unit = /^k[A-Z]/.test(p.symbol) ? 1e3 : /^1M[A-Z]/.test(p.symbol) ? 1e6 : 1;
      const raw = sp?.coingeckoId ? cg[sp.coingeckoId]?.usd : undefined;
      const cgPrice = raw !== undefined ? raw * unit : null;
      const liquidationPrice = Number.isFinite(liq) && liq > 0 ? liq : null;
      return {
        symbol: p.symbol,
        name: sp?.name ?? p.symbol,
        side: Number(p.basePositionLots) >= 0 ? "long" : "short",
        notional: Math.abs(Number(pm?.positionValue.ui ?? 0)),
        entry: Number(p.entryPriceUsd),
        liquidationPrice,
        maintenance: Number(pm?.maintenanceMargin.ui ?? 0),
        coingeckoId: sp?.coingeckoId ?? null,
        coingeckoPrice: cgPrice,
        distancePct: liquidationPrice && cgPrice ? (Math.abs(cgPrice - liquidationPrice) / cgPrice) * 100 : null,
      };
    }).sort((a, b) => b.notional - a.notional);
    return { authority, subaccount: s.subaccountIndex, equity, maintenance, unrealizedPnl: Number(m.unrealizedPnl.ui), health: equity > 0 ? Math.max(0, 100 * (1 - maintenance / equity)) : 0, riskState: m.riskState, riskTier: m.riskTier, positions };
  });
}
