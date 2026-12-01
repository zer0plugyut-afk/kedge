import { route } from "@/server/auth";
import { pingPrice, coingeckoUsage } from "@/server/coingecko";
import { keeperState } from "@/server/keeper";

export const dynamic = "force-dynamic";

/** Cheap liveness for agents and judges. Does one cached CoinGecko price ping; does not touch Velocity. */
export const GET = route(async () => {
  const k = keeperState();
  const usage = coingeckoUsage();
  let cg: { ok: boolean; sol?: number; error?: string } = { ok: false };
  try {
    const p = await pingPrice();
    cg = { ok: p.sol > 0, sol: p.sol };
  } catch (e) {
    cg = { ok: false, error: (e as Error).message };
  }
  const cycleAgeMs = k.lastCycle ? Date.now() - k.lastCycle : null;
  const ok = cg.ok && !k.lastError && (cycleAgeMs === null || cycleAgeMs < 60_000);
  return {
    ok,
    service: "kedge",
    time: new Date().toISOString(),
    uptimeSec: Math.round((Date.now() - usage.bootAt) / 1000),
    keeper: { running: k.started > 0, cycles: k.cycles, lastCycle: k.lastCycle, lastError: k.lastError, cycleMs: k.cycleMs, topUpInFlight: k.topUpInFlight, cycleAgeMs },
    coingecko: { ok: cg.ok, sol: cg.sol, error: "error" in cg ? cg.error : undefined, originCalls: usage.originCalls, cacheHits: usage.cacheHits, auth: "x-cg-pro-api-key", base: "https://pro-api.coingecko.com/api/v3" },
  };
});
