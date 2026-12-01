/**
 * The markets Kedge can guard. Every price comes from CoinGecko; margin parameters come from the venue the market
 * trades on: Velocity devnet's on-chain perp market accounts for SOL, BTC and ETH, and Phoenix's live exchange specs
 * (maintenance = initial margin × maintenance factor) for the long-tail markets Velocity devnet doesn't list.
 */
export type MarketId = "SOL" | "BTC" | "ETH" | "kBONK" | "FARTCOIN" | "PUMP" | "JUP" | "ORE";

export type Market = {
  id: MarketId;
  name: string;
  coingeckoId: string;
  /** Price of one market unit = CoinGecko coin price × multiplier (kBONK is 1,000 BONK). */
  multiplier: number;
  /** Solana mint used for CoinGecko onchain pool data (Orca, Meteora, Raydium…). */
  mint: string;
  /** Velocity devnet perp market index, when Velocity lists it. */
  velocityIndex?: number;
  /** Phoenix mainnet symbol, used for margin specs and the CoinGecko derivatives ticker (funding). */
  phoenix: string;
  longTail: boolean;
  color: string;
};

export const MARKETS: Market[] = [
  { id: "SOL", name: "Solana", coingeckoId: "solana", multiplier: 1, mint: "So11111111111111111111111111111111111111112", velocityIndex: 0, phoenix: "SOL", longTail: false, color: "#9b87f5" },
  { id: "BTC", name: "Bitcoin", coingeckoId: "bitcoin", multiplier: 1, mint: "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", velocityIndex: 1, phoenix: "BTC", longTail: false, color: "#f7931a" },
  { id: "ETH", name: "Ethereum", coingeckoId: "ethereum", multiplier: 1, mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", velocityIndex: 2, phoenix: "ETH", longTail: false, color: "#7d8bd8" },
  { id: "kBONK", name: "Bonk (×1,000)", coingeckoId: "bonk", multiplier: 1000, mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", phoenix: "kBONK", longTail: true, color: "#f6ad00" },
  { id: "FARTCOIN", name: "Fartcoin", coingeckoId: "fartcoin", multiplier: 1, mint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump", phoenix: "FARTCOIN", longTail: true, color: "#5fbf6a" },
  { id: "PUMP", name: "Pump.fun", coingeckoId: "pump-fun", multiplier: 1, mint: "pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn", phoenix: "PUMP", longTail: true, color: "#53d39a" },
  { id: "JUP", name: "Jupiter", coingeckoId: "jupiter-exchange-solana", multiplier: 1, mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", phoenix: "JUP", longTail: true, color: "#2ec7a6" },
  { id: "ORE", name: "Ore", coingeckoId: "ore", multiplier: 1, mint: "oreoU2P8bN6jkk3jbaiVxYnG1dCXcYxwhwyK9jSybcp", phoenix: "ORE", longTail: true, color: "#d58a4b" },
];

export const marketById = (id: string) => MARKETS.find((m) => m.id === id);
