import { route, walletKey } from "@/server/auth";
import { accountView } from "@/server/views";

export const dynamic = "force-dynamic";

export const GET = route(async (_req: Request, ctx: { params: Promise<{ wallet: string }> }) => {
  const { wallet } = await ctx.params;
  return accountView(walletKey(wallet).toBase58());
});
