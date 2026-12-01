/** Tidepool source chains Kedge can (or cannot yet) pull test USDC from, and why. */

export type ChainFamily = "near" | "evm" | "solana" | "sui" | "stellar" | "xrp" | "btc" | "zec" | "hypercore";

export type SourceChainId =
  | "near-testnet"
  | "base-sepolia"
  | "arb-sepolia"
  | "eth-sepolia"
  | "bsc-testnet"
  | "aurora-testnet"
  | "solana-devnet"
  | "sui-testnet"
  | "stellar-testnet"
  | "xrp-testnet"
  | "btc-testnet"
  | "zec-testnet"
  | "hypercore-testnet";

export type SourceChain = {
  id: SourceChainId;
  /** Tidepool `blockchain` field in /v0/tokens. */
  tidepool: string;
  label: string;
  short: string;
  family: ChainFamily;
  /** The keeper can pay a top-up from this chain on this deployment. */
  live: boolean;
  /** Why it isn't live, or a caveat if it is. */
  note: string;
  usdc?: { assetId: string; token: string; decimals: number };
  explorerTx?: (hash: string) => string;
  explorerAddr?: (addr: string) => string;
  rpcEnv?: string;
  defaultRpc?: string;
  chainId?: number;
};

const usdc = (assetId: string, token: string, decimals = 6) => ({ assetId, token, decimals });

/** Every Tidepool chain from GET /v0/tokens, classified honestly. */
export const SOURCE_CHAINS: SourceChain[] = [
  {
    id: "near-testnet",
    tidepool: "near",
    label: "NEAR testnet",
    short: "NEAR",
    family: "near",
    live: true,
    note: "Test USDC on the NEAR reserve, paid with a storage + ft_transfer. One of the Tidepool-supported source chains.",
    usdc: usdc("nep141:usdc.tidepool-sandbox.testnet", "usdc.tidepool-sandbox.testnet"),
    explorerTx: (h) => `https://testnet.nearblocks.io/txns/${h}`,
    explorerAddr: (a) => `https://testnet.nearblocks.io/address/${a}`,
  },
  {
    id: "base-sepolia",
    tidepool: "base",
    label: "Base Sepolia",
    short: "Base",
    family: "evm",
    live: true,
    note: "Test USDC paid as an ERC-20 transfer to the Tidepool deposit address.",
    usdc: usdc("nep141:base-0x38d81431b9f76d9699af7517040d5221d9dea252.tp-omft.testnet", "0x38d81431B9f76d9699AF7517040D5221D9dEA252"),
    explorerTx: (h) => `https://sepolia.basescan.org/tx/${h}`,
    explorerAddr: (a) => `https://sepolia.basescan.org/address/${a}`,
    rpcEnv: "BASE_SEPOLIA_RPC_URL",
    defaultRpc: "https://sepolia.base.org",
    chainId: 84532,
  },
  {
    id: "arb-sepolia",
    tidepool: "arb",
    label: "Arbitrum Sepolia",
    short: "Arbitrum",
    family: "evm",
    live: true,
    note: "Same EVM reserve key as the other Sepolia chains; test USDC on Arbitrum Sepolia.",
    usdc: usdc("nep141:arb-0x38d81431b9f76d9699af7517040d5221d9dea252.tp-omft.testnet", "0x38d81431B9f76d9699AF7517040D5221D9dEA252"),
    explorerTx: (h) => `https://sepolia.arbiscan.io/tx/${h}`,
    explorerAddr: (a) => `https://sepolia.arbiscan.io/address/${a}`,
    rpcEnv: "ARB_SEPOLIA_RPC_URL",
    defaultRpc: "https://sepolia-rollup.arbitrum.io/rpc",
    chainId: 421614,
  },
  {
    id: "eth-sepolia",
    tidepool: "eth",
    label: "Ethereum Sepolia",
    short: "Ethereum",
    family: "evm",
    live: true,
    note: "Tidepool's Ethereum Sepolia USDC is a different contract than Base/Arbitrum.",
    usdc: usdc("nep141:eth-0x2e6ad9e6d59bb4585ea0e6762c3b637dde29dad2.tp-omft.testnet", "0x2e6AD9E6D59bB4585ea0E6762c3b637dde29DAD2"),
    explorerTx: (h) => `https://sepolia.etherscan.io/tx/${h}`,
    explorerAddr: (a) => `https://sepolia.etherscan.io/address/${a}`,
    rpcEnv: "ETH_SEPOLIA_RPC_URL",
    defaultRpc: "https://ethereum-sepolia-rpc.publicnode.com",
    chainId: 11155111,
  },
  {
    id: "bsc-testnet",
    tidepool: "bsc",
    label: "BSC testnet",
    short: "BSC",
    family: "evm",
    live: false,
    note: "Tidepool lists test USDC on BSC testnet (chain 97) and the pay path is wired, but this deployment's EVM reserve has no BNB gas or USDC yet. The Tidepool faucet is site-only.",
    usdc: usdc("nep141:bsc-0x38d81431b9f76d9699af7517040d5221d9dea252.tp-omft.testnet", "0x38d81431B9f76d9699AF7517040D5221D9dEA252"),
    explorerTx: (h) => `https://testnet.bscscan.com/tx/${h}`,
    explorerAddr: (a) => `https://testnet.bscscan.com/address/${a}`,
    rpcEnv: "BSC_TESTNET_RPC_URL",
    defaultRpc: "https://bsc-testnet-rpc.publicnode.com",
    chainId: 97,
  },
  {
    id: "aurora-testnet",
    tidepool: "aurora",
    label: "Aurora testnet",
    short: "Aurora",
    family: "evm",
    live: false,
    note: "Tidepool lists test USDC on Aurora testnet (chain 1313161555) and the pay path is wired, but this deployment's EVM reserve has no Aurora ETH or USDC yet.",
    usdc: usdc("nep141:aur-0x38d81431b9f76d9699af7517040d5221d9dea252.tp-omft.testnet", "0x38d81431B9f76d9699AF7517040D5221D9dEA252"),
    explorerTx: (h) => `https://explorer.testnet.aurora.dev/tx/${h}`,
    explorerAddr: (a) => `https://explorer.testnet.aurora.dev/address/${a}`,
    rpcEnv: "AURORA_TESTNET_RPC_URL",
    defaultRpc: "https://testnet.aurora.dev",
    chainId: 1313161555,
  },
  {
    id: "solana-devnet",
    tidepool: "sol",
    label: "Solana devnet",
    short: "Solana",
    family: "solana",
    live: false,
    note: "Tidepool has a Solana-devnet test USDC, but it is a different mint from Velocity dUSDT. A same-ecosystem swap is possible; Kedge does not hold a funded Solana USDC reserve for it, and the destination is still dUSDT via Tidepool.",
    usdc: usdc("nep141:sol-d48c1adc423a64867ac91ed2e1c0df76da323235.tp-omft.testnet", "7pafEGXSmR35rLKNaD6inpfLYuEnRX9DyBc1c7M8r4Xr"),
    explorerTx: (h) => `https://explorer.solana.com/tx/${h}?cluster=devnet`,
  },
  {
    id: "sui-testnet",
    tidepool: "sui",
    label: "Sui testnet",
    short: "Sui",
    family: "sui",
    live: false,
    note: "Tidepool supports Sui testnet USDC with per-quote deposit addresses, but Kedge has no funded Sui reserve on this deployment (and the public faucet is site-only).",
    usdc: usdc("nep141:sui-f6ecfe107e72d22b7a646dd2cc4f1b2876349c0c.tp-omft.testnet", "0x71a32ced7702bba9a8d23a122971d5973baa610f1689306176ac4f364d68bb3c::tusdc::TUSDC"),
  },
  {
    id: "stellar-testnet",
    tidepool: "stellar",
    label: "Stellar testnet",
    short: "Stellar",
    family: "stellar",
    live: false,
    note: "Tidepool supports Stellar testnet USDC, but deposits use a memo and a different signer than the EVM/NEAR reserves. Not wired as a Kedge reserve yet.",
    usdc: usdc("nep141:stellar-0da9087074a12ebeb5dcdc8bcf33cf163ab498fc.tp-omft.testnet", "GDXABUSRHP4YA5CELHLNJQ4M3TX2BSJ6PEMDFCG2RA4PQLAQLRMFFQAN", 7),
  },
  {
    id: "xrp-testnet",
    tidepool: "xrp",
    label: "XRP Ledger testnet",
    short: "XRP",
    family: "xrp",
    live: false,
    note: "Tidepool lists native XRP only (no test USDC). Kedge tops up in USDC/dUSDT, so XRP is not a source. The official XRPL faucet is required for gas; Tidepool's faucet never drips XRP.",
  },
  {
    id: "btc-testnet",
    tidepool: "btc",
    label: "Bitcoin testnet",
    short: "Bitcoin",
    family: "btc",
    live: false,
    note: "Tidepool lists native BTC only, not test USDC. Not used as a Kedge funding source.",
  },
  {
    id: "zec-testnet",
    tidepool: "zec",
    label: "Zcash testnet",
    short: "Zcash",
    family: "zec",
    live: false,
    note: "Tidepool lists native ZEC only, not test USDC. Not used as a Kedge funding source.",
  },
  {
    id: "hypercore-testnet",
    tidepool: "hypercore",
    label: "Hypercore testnet",
    short: "Hypercore",
    family: "hypercore",
    live: false,
    note: "Tidepool lists Hypercore test USDC, but deposits use a different signing stack than the EVM/NEAR reserves. Not wired.",
    usdc: usdc("nep141:hypercore.tp-omft.testnet", "USDC"),
  },
];

export const chainById = (id: string | undefined | null) => SOURCE_CHAINS.find((c) => c.id === id);
export const liveSourceChains = () => SOURCE_CHAINS.filter((c) => c.live);
export const isLiveSourceChain = (id: unknown): id is SourceChainId => typeof id === "string" && !!chainById(id)?.live;

export const DEFAULT_SOURCE_CHAIN: SourceChainId = "near-testnet";

/** EVM testnets this deployment can pull a capped allowance from (user-approved). */
export const LIVE_EVM_SOURCE_IDS = ["base-sepolia", "arb-sepolia", "eth-sepolia"] as const;
export type LiveEvmSourceId = (typeof LIVE_EVM_SOURCE_IDS)[number];
export const isLiveEvmSourceChain = (id: unknown): id is LiveEvmSourceId =>
  typeof id === "string" && (LIVE_EVM_SOURCE_IDS as readonly string[]).includes(id) && !!chainById(id)?.live;
export const liveEvmSourceChains = () => SOURCE_CHAINS.filter((c) => isLiveEvmSourceChain(c.id));
export const DEFAULT_WALLET_CHAIN: LiveEvmSourceId = "base-sepolia";
export const TIDEPOOL_FAUCET = "https://www.usetidepool.tech";
