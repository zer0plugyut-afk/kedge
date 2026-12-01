import type { MarketId } from "./markets";

/** Past crashes Kedge can replay. Candles come from CoinGecko (onchain pool OHLCV or coin OHLC), never invented. */
export type Scenario = {
  id: string;
  title: string;
  blurb: string;
  market: MarketId;
  side: "long" | "short";
  leverage: number;
  margin: number;
  source: { kind: "pool"; pool: string; dex: string; aggregate: 5; token: "base" | "quote" } | { kind: "coin"; coingeckoId: string };
  fromSec: number;
  toSec: number;
  /** Real milliseconds per candle while replaying. */
  tickMs: number;
};

export const SCENARIOS: Scenario[] = [
  {
    id: "fartcoin-2025-10-10",
    title: "FARTCOIN, 10 Oct 2025",
    blurb: "The October 10 cascade on a long-tail memecoin: about −37% in eight hours, most of it inside two. 5-minute candles from the Raydium FARTCOIN/SOL pool.",
    market: "FARTCOIN",
    side: "long",
    leverage: 3,
    margin: 50,
    source: { kind: "pool", pool: "Bzc9NZfMqkXR6fz1DBph7BDf9BroyEf6pnzESP7v5iiw", dex: "Raydium", aggregate: 5, token: "base" },
    fromSec: 1760101200,
    toSec: 1760144400,
    tickMs: 650,
  },
  {
    id: "sol-2025-10-10",
    title: "SOL, 10 Oct 2025",
    blurb: "The same night on SOL: from $222 to a $173 wick in under an hour. 5-minute candles from the Orca SOL/USDC Whirlpool, margined with Velocity devnet's SOL-PERP maintenance ratio.",
    market: "SOL",
    side: "long",
    leverage: 4,
    margin: 60,
    source: { kind: "pool", pool: "HJPjoWUrhoZzkNfRpHuieeFk9WcZWjwy6PBjZ81ngndJ", dex: "Orca", aggregate: 5, token: "quote" },
    fromSec: 1760104800,
    toSec: 1760148000,
    tickMs: 650,
  },
];

export const scenarioById = (id: string) => SCENARIOS.find((s) => s.id === id);
