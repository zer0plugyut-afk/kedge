/** On-chain evidence Kedge links to from the UI and docs (Solana devnet). */
export const PROOFS = {
  /** The keeper, as delegate, deposited into the demo account. */
  delegateDeposit: "5ANhiWMRPNUjHKa8BZvztyz8LPyoQFUggrizR39Qricr7FTjhK2JSmYJXQtxjNkdJXCDkbPXyFj8shUCit447ZKp",
  /** The keeper tried to withdraw from the demo account; the program refused (ConstraintHasOne, 0x7d1). */
  refusedWithdraw: "2hfTH9rgLAykRTVpcCdq7LEHkMaQ8RFsGg1y6oDBeTcVsrrmyLyk7kfRmvVsC68MZMSnHhgb2sMEVqKBgp3ENYvN",
  /** A maker-matched fill attempt refused: "oracle not valid for match fills" (devnet oracle ~46 days stale). */
  staleOracle: "2FBaC8sjxqMZrp6Kzz3KpE2fVGuT1ysKiePomGJkTTh2Tb48Zrcvpz65Nz8PoqozhWxhfG81ZKqELrEz6sPQMniN",
  /** Flash Trade devnet: the keeper (depositor) funded the demo wallet's Flash deposit ledger with 5 USDC via deposit_direct; the owner did not sign. */
  flashDepositDirect: "4bGf2tBrXoCV91dHsh2gY3mFEewLkEeEVsZ2qBW3obuH56Pu1JDBTVd6cY1qyZjYRwjD95mNhcRmxybZQXsahT4Y",
} as const;
/** The demo wallet whose Flash devnet ledger the keeper funded. */
export const DEMO_FLASH_OWNER = "36NRe6kU6S6rZe3V8utmXHWMu9ajae32kBWhTXNZVNZS";
export const FLASH_DEVNET_PROGRAM = "FTPP4jEWW1n8s2FEccwVfS9KCPjpndaswg7Nkkuz4ER4";
export const VELOCITY_PROGRAM = "vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P";
export const DEMO_VELOCITY_USER = "A6SAcW7kRtQgdQRSZ3rUP47iPuDAVfX9CLx6y8qSndcc";
