import { PROOFS } from "./proofs";

export type VerifiedChain = "solana-devnet" | "near-testnet" | "tidepool" | "base-sepolia" | "arb-sepolia" | "eth-sepolia";
export type VerifiedTx = { id: string; chain: VerifiedChain; label: string; hash: string; url: string };

const sol = (sig: string): VerifiedTx => ({ id: sig.slice(0, 8), chain: "solana-devnet", label: "", hash: sig, url: `https://explorer.solana.com/tx/${sig}?cluster=devnet` });
const near = (hash: string): VerifiedTx => ({ id: hash.slice(0, 8), chain: "near-testnet", label: "", hash, url: `https://testnet.nearblocks.io/txns/${hash}` });
const tide = (addr: string): VerifiedTx => ({ id: addr.slice(0, 8), chain: "tidepool", label: "Tidepool swap", hash: addr, url: `https://www.usetidepool.tech/v0/status?depositAddress=${addr}` });
const evm = (chain: "base-sepolia" | "arb-sepolia" | "eth-sepolia", hash: string, url: string): VerifiedTx => ({ id: hash.slice(2, 10), chain, label: "", hash, url });

export type VerifiedTopUp = { amount: number; hops: VerifiedTx[] };

/** Real testnet top-ups from the 10 Oct 2025 FARTCOIN crash replay, run live on 1 Dec 2026. */
export const FARTCOIN_REPLAY_TOPUPS: VerifiedTopUp[] = [
  { amount: 16.48, hops: [
    { ...tide("6a166a29a980b787d90124aebe2e67f1eb3b6e2338cbda650873d90f6c6c970c") },
    { ...near("HR4dsL9xMASh9yyXV9aZRdDgYU8euBynQtWfeWYJ5h9N"), label: "NEAR deposit" },
    { ...near("DXNhF7KKbpFVneu4ZQ1J53DzA2tETf2RgvTKytxTvV38"), label: "Intent settled" },
    { ...sol("2opysL3npTYfKA7awGDLSUp6i47SUdkbeKZDT6nLQMnAGX2CzDzR2Ss4LZCgN1bq1tcauVf6F4jDngoPoJNb3LjA"), label: "Solana payout" },
    { ...sol("3SQhaRxSCdHHbK6qfcb3hckAtHehYxsCVDMYZApB89aJYH1wach79fo8gRYcpoEDaEPikYpHRybSf8a313phHF1u"), label: "Velocity deposit" },
  ] },
  { amount: 21.78, hops: [
    { ...tide("8c7dd4864ead3c2c1a052b78479bd756fb97c9944277239a3becffc91dbe97c5") },
    { ...near("FAjuM2W7UnAJqsr4Ac1PLvLBmCtvRpY1FwA6A4kbzQoV"), label: "NEAR deposit" },
    { ...near("2gp7A43QtrEeEurggAc5xRSDhTyBwK49FwsUN4PF3BKw"), label: "Intent settled" },
    { ...sol("HWiQq8mBLe6PtGCGLxn82xqW5YH25pNiMnkcPY6oEebQ8NNrDcQ45STPoi2uQVV66zexRTv1mvU7qdmyyCcwEMt"), label: "Solana payout" },
    { ...sol("3jUDpmqUB7BfhXFBb2QJASUNE9Rhdj4tBrF3BD9UVcTYgLxMFNi6suLmWx3v5hYyTLFCHgp6XD9mQBJhhVLXoC3W"), label: "Velocity deposit" },
  ] },
  { amount: 10.77, hops: [
    { ...tide("9720c889746ba741716ca6d9fdc0c49c04740345fc85e045ea271d3afc7a4560") },
    { ...near("EB4TQSNfimuxJQzxaR1Q8K5dPtD9GtxYsq9bMYYmFKpG"), label: "NEAR deposit" },
    { ...near("ASnKRs1hLccTizcQnju6eAKzAnDvgqFtZuRJY7DzqyZ6"), label: "Intent settled" },
    { ...sol("4LmsvpVL9UQqjnEhP8M8BDWSZpcoGLPhRxQrR3Xy3oUZEnYRygB757PLrK62tLRhmCWiJMvFHDXbE7cy7cmneR4f"), label: "Solana payout" },
    { ...sol("5pA9Z88ZeYKUeXZLKG7U4ZBe32pUTYaNMRkHy6pEa3V21xPe3MrYYquJZ4h3hyqrv4Jv8bx85TdgjLXKwDdTdaH3"), label: "Velocity deposit" },
  ] },
  { amount: 7.4, hops: [
    { ...tide("7f58fb71497aa0bc20008a03caa15381fdc1d0a8dae212190f7178f966d16c10") },
    { ...near("59cNzbLBjMtHzs5EpzR7Gkyjjzj1N2UHexkPWybH1VWF"), label: "NEAR deposit" },
    { ...near("FbcW2az79b1dgUsuJgUMCq3xDHjMqwqGKWJQtWWDgHgm"), label: "Intent settled" },
    { ...sol("4U1vjVPezFYGy6sjbYuSmfXVLcT6DWcow3jqCLgXvzyaibRJqrb9N46zhkBGFLKD2h25Qo2hKSWAv46mw9UZaXfg"), label: "Solana payout" },
    { ...sol("4VAYHvHkioYb8j2foGDWidJbaNFqMTwC4WUSasnED5tc5z8EPBmrSAYpfRCTmH182pJv6zWhur3atJGejRSyi4cj"), label: "Velocity deposit" },
  ] },
];


/** Real multi-chain top-ups, 1 Dec 2026 ~18:45 Africa/Accra (UTC), demo account 36NRe6k…, reserve 0x38A9D3dB…. */
export const MULTICHAIN_TOPUPS: (VerifiedTopUp & { sourceChain: "base-sepolia" | "arb-sepolia" | "eth-sepolia" })[] = [
  { amount: 3, sourceChain: "base-sepolia", hops: [
    { ...tide("0x1c04bE4eF4FB17d5287Fe6Ed80048E1787acd1b6") },
    { ...evm("base-sepolia", "0x3969e55cb0855af79fe97b31349774c4bb4ba679e7035585a52aa7758e718a2b", "https://sepolia.basescan.org/tx/0x3969e55cb0855af79fe97b31349774c4bb4ba679e7035585a52aa7758e718a2b"), label: "Base Sepolia USDC transfer" },
    { ...near("8Y919jR4LXwrAzqir3dWqkPwjNvzoGVNhLVRK9qDP2e8"), label: "Intent settled" },
    { ...sol("JZsfo7V5188ApoMYMuX1BiE4HFYNKwv91aXtvJX75UQFPvAWbZpHqid14PFrUFHwnuverPfn22kNMgTPUa3uo9c"), label: "Solana payout" },
    { ...sol("5QdvDrtZS4VpScabPneSfFt6zP7CvhNfM4K96ZwH8KQ1FbsGdytKYZphPHmHj2HnB9bdNPaXuxtUUvMP91qVsCgJ"), label: "Velocity deposit" },
  ] },
  { amount: 3, sourceChain: "eth-sepolia", hops: [
    { ...tide("0x9008Ba5a11dFcD653597895175B909326ed9755d") },
    { ...evm("eth-sepolia", "0xe797ef3d63027f6b5f3d6c8b194a16610c448859bc7b5069f23fc3262cde5450", "https://sepolia.etherscan.io/tx/0xe797ef3d63027f6b5f3d6c8b194a16610c448859bc7b5069f23fc3262cde5450"), label: "Ethereum Sepolia USDC transfer" },
    { ...near("D5JWCN7ACx8WdZECS8FRkXmWSjpmZ56KJaYA2h3mjeJ4"), label: "Intent settled" },
    { ...sol("XfTseuYuusSmmz4KoBcQE23JK2vKSW89f9mMZPogVdkGfXNiWt4RzAG8ZJ1pUanhZA2Xi4G1gKvgdNXRcSydvch"), label: "Solana payout" },
    { ...sol("46kduEaECHDjmJUkVJDhUEEZYYBmviZEuf723QhbV9T46TFnrufppUwpjynZP4uVdHESmpTgXGexsEJ7tgbHwGTK"), label: "Velocity deposit" },
  ] },
  { amount: 0.8, sourceChain: "arb-sepolia", hops: [
    { ...tide("0x12c1fFEA26AEde3799183b9D9d1b5a1A1b7f6B41") },
    { ...evm("arb-sepolia", "0x1afd83d38ab29ee095228421c25bae2cd0fd06812a0276fa820265b66de43157", "https://sepolia.arbiscan.io/tx/0x1afd83d38ab29ee095228421c25bae2cd0fd06812a0276fa820265b66de43157"), label: "Arbitrum Sepolia USDC transfer" },
    { ...near("8ynftVREQk1RSwGg75VpNyEHBSum7UHKWhiTr26HK7SK"), label: "Intent settled" },
    { ...sol("mYTxThhsMkxTCCmTCWtQzE8kn7jBnASjisVvqruD9fLUwdS15MvgVnCMoiT2kLpTHLNYPLpvKn6J8VdNBTBB5EP"), label: "Solana payout" },
    { ...sol("37L3Kr15WgKgXPBnFC9yETUeLypcADkZmVLMd2Hti8ooPeZfgsVSiQjFpKwaodHpSVepMid5xTsm14CghA3McnVf"), label: "Velocity deposit" },
  ] },
];

/** Earlier live top-ups and program proofs the Docs page also links. */
export const PROOF_TXS: VerifiedTx[] = [
  { ...sol(PROOFS.delegateDeposit), label: "Keeper deposits as delegate (earlier 3 USDC top-up)" },
  { ...sol(PROOFS.refusedWithdraw), label: "Keeper withdraw refused (ConstraintHasOne)" },
  { ...sol(PROOFS.staleOracle), label: "Velocity fill refused: stale oracle" },
  { ...near("4jUqxcq9NKhKxAkMheVQ5DZVvfPPsStCPHsT1bxGD62R"), label: "NEAR payment, first 3 USDC top-up" },
  { ...near("J7qwtrXopD4kQedenuAy4rjtqbWyzSLNF7b557ctFyVu"), label: "Intent settled, first 3 USDC top-up" },
  { ...sol("4wNPFmJPUpqLYhrRE9YWfJWpwrdVcRyVa6MJkarh4ZEvydWTTSg7mHWzqPq8d8c28T1tYUkMLMGEgpFoEGYYyuBV"), label: "Solana payout, first 3 USDC top-up" },
];

export const ALL_VERIFIED: VerifiedTx[] = [
  ...PROOF_TXS,
  ...FARTCOIN_REPLAY_TOPUPS.flatMap((t) => t.hops),
  ...MULTICHAIN_TOPUPS.flatMap((t) => t.hops),
];
