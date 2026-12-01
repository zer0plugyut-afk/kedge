import { route } from "@/server/auth";
import { coingeckoCalls } from "@/server/coingecko";
import { VELOCITY, config } from "@/server/config";
import { keeperState } from "@/server/keeper";
import { store } from "@/server/store";
import { treasury } from "@/server/topup";
import { velocityMarkets } from "@/server/velocity";

export const dynamic = "force-dynamic";

/** Public health of the system: keeper loop, reserve, Velocity markets (oracle age), recent top-ups. */
export const GET = route(async () => {
  const [t, markets] = await Promise.all([treasury(), velocityMarkets().catch(() => [])]);
  return {
    keeper: keeperState(),
    treasury: t,
    demoWallet: config.demo().publicKey.toBase58(),
    velocity: { programId: VELOCITY.programId, markets, staleOracleTx: VELOCITY.staleOracleTx, refusedWithdrawTx: VELOCITY.refusedWithdrawTx },
    coingeckoCalls: coingeckoCalls(),
    recentTopUps: store.recentTopUps(8).map(({ wallet, ...r }) => ({ ...r, wallet })),
  };
});
