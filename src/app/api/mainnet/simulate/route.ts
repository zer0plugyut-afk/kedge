import { PublicKey } from "@solana/web3.js";
import { route, HttpError, limit, clientIp } from "@/server/auth";
import { simulateMainnet } from "@/server/mainnet";
import { MAINNET_ORIGINS, type MainnetOrigin } from "@/server/intents";

export const dynamic = "force-dynamic";

/** Read-only mainnet dry run for agents and the in-app Mainnet switch. Never signs or sends a transaction. */
export const GET = route(async (req: Request) => {
  limit(`mainnet:${clientIp(req)}`, 30, 600_000);
  const url = new URL(req.url);
  const trader = url.searchParams.get("trader")?.trim() ?? "";
  if (!trader) throw new HttpError(400, "Pass ?trader=<Solana address>");
  try {
    if (!PublicKey.isOnCurve(new PublicKey(trader).toBytes())) throw new Error();
  } catch {
    throw new HttpError(400, "Not a valid Solana wallet address");
  }
  const originRaw = (url.searchParams.get("origin") ?? "base") as MainnetOrigin;
  const origin = MAINNET_ORIGINS.includes(originRaw) ? originRaw : "base";
  return simulateMainnet(trader, origin);
});
