import { HttpError, limit, clientIp, route } from "@/server/auth";
import { phoenixTrader } from "@/server/phoenix";

export const dynamic = "force-dynamic";

/** Read-only Phoenix (mainnet) watch: a trader's live margin, each position priced by CoinGecko. */
export const GET = route(async (req: Request, ctx: { params: Promise<{ authority: string }> }) => {
  const { authority } = await ctx.params;
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(authority)) throw new HttpError(400, "Not a Solana address");
  limit(`phoenix:${clientIp(req)}`, 60, 600_000);
  return { accounts: await phoenixTrader(authority) };
});
