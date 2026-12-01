import { SCENARIOS } from "@/lib/scenarios";
import { clientIp, HttpError, limit, route } from "@/server/auth";
import { replayBudget, replayState, startReplay } from "@/server/replay";

export const dynamic = "force-dynamic";

export const GET = route(async () => ({ scenarios: SCENARIOS, replay: replayState(), budget: await replayBudget() }));

/** Start a replay. One at a time for everyone; real top-ups at most once every 10 minutes. */
export const POST = route(async (req: Request) => {
  const body = (await req.json().catch(() => ({}))) as { scenario?: string; real?: boolean };
  limit(`replay:${clientIp(req)}`, 6, 3_600_000);
  try {
    return { replay: startReplay(String(body.scenario), body.real !== false) };
  } catch (e) {
    throw new HttpError(409, (e as Error).message);
  }
});
