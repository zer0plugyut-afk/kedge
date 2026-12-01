import { isLiveEvmSourceChain } from "@/lib/chains";
import { route, HttpError } from "@/server/auth";
import { evmAccountState, evmSpenderAddress } from "@/server/evm";
import { isAddress } from "viem";

export const dynamic = "force-dynamic";

/** Public read of a user's test USDC, gas, and remaining allowance on a live EVM source chain. Never spends. */
export const GET = route(async (req: Request) => {
  const url = new URL(req.url);
  const chain = url.searchParams.get("chain");
  const owner = url.searchParams.get("owner") ?? "";
  if (!isLiveEvmSourceChain(chain)) throw new HttpError(400, "chain must be eth-sepolia, base-sepolia or arb-sepolia");
  if (!isAddress(owner)) throw new HttpError(400, "owner must be a valid EVM address");
  const state = await evmAccountState(chain, owner);
  return {
    chain,
    owner,
    spender: evmSpenderAddress(),
    token: state?.token ?? null,
    decimals: state?.decimals ?? 6,
    usdc: state?.usdc ?? null,
    gas: state?.gas ?? null,
    allowance: state?.allowance ?? null,
    faucet: "https://www.usetidepool.tech",
  };
});
