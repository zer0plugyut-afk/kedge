import "server-only";

/**
 * Mainnet NEAR Intents 1Click quotes. Every call from Kedge sets dry: true, so the API never returns a
 * deposit address and nothing is ever paid. Live execution on mainnet is not implemented and is not called.
 * API: https://docs.near-intents.org/api-reference/oneclick/request-a-swap-quote
 */
const HOST = "https://1click.chaindefuser.com";
/** Official 1Click docs example address, used only so refundTo is a well-formed EVM address. Never sent. */
const PLACEHOLDER_REFUND = "0x2527D02599Ba641c19FEa793cD0F167589a0f10D";

export const MAINNET_USDC = {
  base: { id: "base", label: "Base", assetId: "nep141:base-0x833589fcd6edb6e08f4c7c32d4f71b54bda02913.omft.near", decimals: 6, token: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" },
  arb: { id: "arb", label: "Arbitrum", assetId: "nep141:arb-0xaf88d065e77c8cc2239327c5edb3a432268e5831.omft.near", decimals: 6, token: "0xaf88d065e77c8cc2239327c5edb3a432268e5831" },
  eth: { id: "eth", label: "Ethereum", assetId: "nep141:eth-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.omft.near", decimals: 6, token: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48" },
  sol: { id: "sol", label: "Solana", assetId: "nep141:sol-5ce3bf3a31af18be40ba30f721101b4341690186.omft.near", decimals: 6, token: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
} as const;

export type MainnetOrigin = keyof typeof MAINNET_USDC & ("base" | "arb" | "eth");
export const MAINNET_ORIGINS: MainnetOrigin[] = ["base", "arb", "eth"];

export type DryQuote = {
  ok: boolean;
  dry: true;
  origin: string;
  originLabel: string;
  destination: string;
  amountIn: number;
  amountOut: number;
  amountInUsd: number | null;
  amountOutUsd: number | null;
  feeUsd: number | null;
  etaSeconds: number | null;
  route: string;
  error?: string;
};

export async function dryQuote(opts: { origin: MainnetOrigin; usd: number; recipient: string }): Promise<DryQuote> {
  const origin = MAINNET_USDC[opts.origin];
  const dest = MAINNET_USDC.sol;
  const amount = BigInt(Math.max(1, Math.round(opts.usd * 10 ** origin.decimals))).toString();
  const route = `${origin.label} USDC → Solana USDC via NEAR Intents 1Click (dry: true, no deposit)`;
  const base: DryQuote = { ok: false, dry: true, origin: origin.id, originLabel: origin.label, destination: dest.label, amountIn: opts.usd, amountOut: 0, amountInUsd: null, amountOutUsd: null, feeUsd: null, etaSeconds: null, route };
  try {
    const res = await fetch(`${HOST}/v0/quote`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "user-agent": "kedge-dry/1.0" },
      body: JSON.stringify({
        dry: true,
        swapType: "EXACT_INPUT",
        slippageTolerance: 100,
        originAsset: origin.assetId,
        depositType: "ORIGIN_CHAIN",
        destinationAsset: dest.assetId,
        amount,
        recipient: opts.recipient,
        recipientType: "DESTINATION_CHAIN",
        refundTo: PLACEHOLDER_REFUND,
        refundType: "ORIGIN_CHAIN",
        deadline: new Date(Date.now() + 30 * 60_000).toISOString(),
        referral: "kedge",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const json = (await res.json()) as {
      quote?: { amountIn?: string; amountOut?: string; amountInUsd?: string; amountOutUsd?: string; timeEstimate?: number; depositAddress?: string };
      message?: string;
      error?: string;
    };
    if (!res.ok) return { ...base, error: json.message ?? json.error ?? `1Click ${res.status}` };
    const q = json.quote;
    if (!q) return { ...base, error: "1Click returned no quote" };
    // Belt and braces: a dry quote must never be treated as payable.
    if (q.depositAddress) return { ...base, error: "Refusing a 1Click response that included a deposit address" };
    const amountIn = Number(q.amountIn ?? amount) / 10 ** origin.decimals;
    const amountOut = Number(q.amountOut ?? 0) / 10 ** dest.decimals;
    const amountInUsd = q.amountInUsd != null ? Number(q.amountInUsd) : null;
    const amountOutUsd = q.amountOutUsd != null ? Number(q.amountOutUsd) : null;
    const feeUsd = amountInUsd != null && amountOutUsd != null ? amountInUsd - amountOutUsd : amountIn - amountOut;
    return { ...base, ok: true, amountIn, amountOut, amountInUsd, amountOutUsd, feeUsd, etaSeconds: q.timeEstimate ?? null };
  } catch (e) {
    return { ...base, error: (e as Error).message.slice(0, 200) };
  }
}
