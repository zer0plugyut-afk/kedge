import "server-only";
import { ASSETS, config } from "./config";

/**
 * Tidepool: a NEAR Intents / 1Click-compatible testnet. Kedge asks for an EXACT_INPUT quote (test USDC on the source
 * chain → Velocity dUSDT on Solana devnet, paid to the keeper), pays the quote's deposit address, then polls status.
 */
/** viewKey is set only on confidential quotes. Keep it server-side: it unlocks the unredacted status. */
export type Quote = { depositAddress: string; amountIn: string; amountOut: string; minAmountOut: string; timeEstimate: number; correlationId: string; deadline: string; confidential: boolean; viewKey: string | null };
export type SwapStatus = { status: string; originTxs: { hash: string; url: string }[]; destinationTxs: { hash: string; url: string }[] };

async function call<T>(method: "GET" | "POST", path: string, body?: unknown, timeoutMs = 20_000): Promise<T> {
  const res = await fetch(`${config.tidepool}${path}`, {
    method,
    headers: { "content-type": "application/json", "x-api-key": "kedge" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = (await res.json().catch(() => ({}))) as T & { message?: string; error?: string };
  if (!res.ok) throw new Error(`Tidepool ${res.status}: ${json.message ?? json.error ?? "request failed"}`);
  return json;
}

export async function quote(opts: { originAsset: string; amountBase: bigint; recipient: string; refundTo: string; dry?: boolean; confidential?: boolean }): Promise<Quote> {
  type Raw = { correlationId: string; quote: Omit<Quote, "correlationId" | "confidential" | "viewKey">; confidential?: { viewKey?: string } };
  const r = await call<Raw>("POST", "/v0/quote", {
    dry: !!opts.dry,
    swapType: "EXACT_INPUT",
    slippageTolerance: 100,
    originAsset: opts.originAsset,
    depositType: "ORIGIN_CHAIN",
    destinationAsset: ASSETS.solDusdt.assetId,
    amount: opts.amountBase.toString(),
    refundTo: opts.refundTo,
    refundType: "ORIGIN_CHAIN",
    recipient: opts.recipient,
    recipientType: "DESTINATION_CHAIN",
    deadline: new Date(Date.now() + 30 * 60_000).toISOString(),
    referral: "kedge",
    // Public is the default. "basic" settles as a Confidential Intents swap: no public tx links the deposit to the payout.
    ...(opts.confidential ? { confidentiality: "basic" } : {}),
    // A live confidential quote waits for the OutLayer TEE to seal the route (10 to 70 s in Tidepool's tests).
  }, opts.confidential && !opts.dry ? 150_000 : 20_000);
  return { ...r.quote, correlationId: r.correlationId, confidential: !!opts.confidential, viewKey: r.confidential?.viewKey ?? null };
}

/** Tells Tidepool which origin tx paid the deposit (speeds detection; optional). */
export const submitDeposit = (txHash: string, depositAddress: string) => call("POST", "/v0/deposit/submit", { txHash, depositAddress }).catch(() => undefined);

/** Pass the viewKey (server-side only) to read a confidential swap's unredacted status. */
export async function status(depositAddress: string, viewKey?: string | null): Promise<SwapStatus> {
  type H = { hash: string; explorerUrl: string };
  const r = await call<{ status: string; swapDetails?: { originChainTxHashes?: H[]; destinationChainTxHashes?: H[] } }>("GET", `/v0/status?depositAddress=${encodeURIComponent(depositAddress)}${viewKey ? `&viewKey=${encodeURIComponent(viewKey)}` : ""}`);
  const map = (xs?: H[]) => (xs ?? []).map((x) => ({ hash: x.hash, url: x.explorerUrl }));
  return { status: r.status, originTxs: map(r.swapDetails?.originChainTxHashes), destinationTxs: map(r.swapDetails?.destinationChainTxHashes) };
}

export const swapExplorerUrl = (depositAddress: string) => `${config.tidepool}/v0/status?depositAddress=${encodeURIComponent(depositAddress)}`;
