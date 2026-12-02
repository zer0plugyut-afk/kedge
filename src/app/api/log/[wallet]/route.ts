import { route, walletKey } from "@/server/auth";
import { store } from "@/server/store";
import { maskEventData } from "@/server/privacy";

export const dynamic = "force-dynamic";

/** The decision log: every decision with its inputs, and every top-up with its receipts. Public, read-only. */
export const GET = route(async (req: Request, ctx: { params: Promise<{ wallet: string }> }) => {
  const wallet = walletKey((await ctx.params).wallet).toBase58();
  const sp = new URL(req.url).searchParams;
  const before = Number(sp.get("before")) || undefined;
  const events = store.events(wallet, Math.min(100, Number(sp.get("limit")) || 50), before).map((e) => ({ ...e, data: maskEventData(e.data) }));
  return { events, next: events.length ? events[events.length - 1].id : null };
});
