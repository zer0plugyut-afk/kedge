import { clientIp, HttpError, limit, route } from "@/server/auth";
import { flashAccount, flashDecisions, flashKeeperState } from "@/server/flash";
import { FLASH_ER_RPC, FLASH_USDC } from "@/server/flash-core";
import { store } from "@/server/store";

export const dynamic = "force-dynamic";

/** Flash Trade (devnet) watch: positions, margin and deposit ledger for one wallet, read and cached by the server. */
export const GET = route(async (req: Request, ctx: { params: Promise<{ wallet: string }> }) => {
  const { wallet } = await ctx.params;
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) throw new HttpError(400, "Not a Solana address");
  limit(`flash:${clientIp(req)}`, 60, 600_000);
  const g = store.guard(wallet);
  return {
    account: await flashAccount(wallet),
    guard: { enabled: store.flashGuard(wallet), maxTopUp: g.maxTopUp, dailyCap: g.dailyCap, spent24h: store.spent24h(wallet).spent },
    decisions: flashDecisions(wallet),
    topUps: store.topUps(wallet, 20).filter((t) => t.position_id === null && t.steps[0]?.label.includes("Flash")).slice(0, 5),
    keeper: flashKeeperState(),
    meta: { usdcMint: FLASH_USDC.toBase58(), rollupRpc: FLASH_ER_RPC },
  };
});
