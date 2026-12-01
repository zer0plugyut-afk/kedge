import { SOURCE_CHAINS } from "@/lib/chains";
import { route } from "@/server/auth";
import { treasury } from "@/server/topup";

export const dynamic = "force-dynamic";

/** Agent-facing inventory of Tidepool source chains, which are live, balances, and why the rest aren't. */
export const GET = route(async () => {
  const t = await treasury();
  const byId = new Map(t.sources.map((s) => [s.id, s]));
  return {
    live: t.sources.filter((s) => s.live).map((s) => s.id),
    evmReserve: t.evmAddress,
    evmSpender: t.evmAddress,
    nearReserve: t.reserveAccount,
    destination: { chain: "solana-devnet", asset: "Velocity dUSDT", mint: "GqmEqYsy8EyvofDpmtFxK8zhYrgWgNokAtYoduQdL7v6" },
    chains: SOURCE_CHAINS.map((c) => {
      const row = byId.get(c.id);
      return {
        id: c.id,
        label: c.label,
        family: c.family,
        live: c.live,
        note: c.note,
        usdc: row?.usdc ?? null,
        gas: row?.gas ?? null,
        address: row?.address ?? null,
        assetId: c.usdc?.assetId ?? null,
        token: c.usdc?.token ?? null,
      };
    }),
  };
});
