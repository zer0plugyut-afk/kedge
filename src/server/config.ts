import "server-only";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { PROOFS, VELOCITY_PROGRAM } from "@/lib/proofs";

/** Server configuration, from the environment only. Secrets are read here and never logged or returned by an API. */
const env = (k: string, fallback?: string) => {
  const v = process.env[k]?.trim();
  if (v) return v;
  if (fallback !== undefined) return fallback;
  throw new Error(`${k} is not set`);
};
const optional = (k: string) => process.env[k]?.trim() || undefined;

function keypair(k: string): Keypair {
  const raw = env(k);
  const bytes = raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw) as number[]) : bs58.decode(raw);
  return Keypair.fromSecretKey(bytes);
}

export const config = {
  coingeckoKey: () => env("COINGECKO_API_KEY"),
  coingeckoBase: "https://pro-api.coingecko.com/api/v3",
  solanaRpc: () => env("SOLANA_RPC_URL", "https://api.devnet.solana.com"),
  keeper: () => keypair("KEEPER_SECRET_KEY"),
  demo: () => keypair("DEMO_SECRET_KEY"),
  tidepool: env("TIDEPOOL_URL", "https://www.usetidepool.tech"),
  nearRpc: () => env("NEAR_RPC_URL", "https://rpc.testnet.fastnear.com"),
  nearArchivalRpc: () => env("NEAR_ARCHIVAL_RPC_URL", "https://archival-rpc.testnet.fastnear.com"),
  nearReserve: { account: () => env("NEAR_RESERVE_ACCOUNT", "kedge-reserve.testnet"), key: () => env("NEAR_RESERVE_KEY") },
  evmReserveKey: () => optional("EVM_RESERVE_KEY"),
  baseSepoliaRpc: () => env("BASE_SEPOLIA_RPC_URL", "https://sepolia.base.org"),
  /* Per-chain RPC overrides live in src/lib/chains.ts (BASE_SEPOLIA_RPC_URL, ARB_SEPOLIA_RPC_URL, …). */
  dataDir: env("DATA_DIR", "./data"),
  keeperEnabled: optional("KEEPER_DISABLED") !== "1",
};

/** Tidepool assets the keeper moves: test USDC in, Velocity devnet dUSDT out on Solana devnet. */
export const ASSETS = {
  nearUsdc: { assetId: "nep141:usdc.tidepool-sandbox.testnet", contract: "usdc.tidepool-sandbox.testnet", decimals: 6 },
  baseUsdc: { assetId: "nep141:base-0x38d81431b9f76d9699af7517040d5221d9dea252.tp-omft.testnet", token: "0x38d81431B9f76d9699AF7517040D5221D9dEA252", decimals: 6 },
  solDusdt: { assetId: "nep141:sol-359dce8bbf715369c0b3b1bdd9ad1c4b47f4484b.tp-omft.testnet", mint: "GqmEqYsy8EyvofDpmtFxK8zhYrgWgNokAtYoduQdL7v6", decimals: 6 },
} as const;

export const VELOCITY = {
  programId: VELOCITY_PROGRAM,
  faucetProgram: "V4v1mQiAdLz4qwckEb45WqHYceYizoib39cDBHSWfaB",
  quoteMint: ASSETS.solDusdt.mint,
  staleOracleTx: PROOFS.staleOracle,
  refusedWithdrawTx: PROOFS.refusedWithdraw,
} as const;
