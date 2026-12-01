import { PROOFS } from "./proofs";

export type VerifiedTx = { id: string; chain: "solana-devnet" | "near-testnet" | "tidepool"; label: string; hash: string; url: string };

const sol = (sig: string): VerifiedTx => ({ id: sig.slice(0, 8), chain: "solana-devnet", label: "", hash: sig, url: `https://explorer.solana.com/tx/${sig}?cluster=devnet` });
const near = (hash: string): VerifiedTx => ({ id: hash.slice(0, 8), chain: "near-testnet", label: "", hash, url: `https://testnet.nearblocks.io/txns/${hash}` });
const tide = (addr: string): VerifiedTx => ({ id: addr.slice(0, 8), chain: "tidepool", label: "Tidepool swap", hash: addr, url: `https://www.usetidepool.tech/v0/status?depositAddress=${addr}` });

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
];
