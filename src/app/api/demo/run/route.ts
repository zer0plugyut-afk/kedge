import { route } from "@/server/auth";
import { FARTCOIN_REPLAY_TOPUPS } from "@/lib/verified";

export const dynamic = "force-dynamic";

/**
 * Self-contained narrated demo of the 10 Oct 2025 FARTCOIN crash, with the four real testnet top-ups that ran
 * during a live replay on 1 Dec 2026. This endpoint does not move funds and does not start a new replay.
 */
export const POST = route(async () => {
  const spent = FARTCOIN_REPLAY_TOPUPS.reduce((s, t) => s + t.amount, 0);
  const story = [
    { t: "2025-10-10 13:00 UTC", title: "A 5× FARTCOIN long is opened", body: "50 dUSDT margin, entry $0.659, maintenance 5% from Phoenix's FARTCOIN market spec. CoinGecko 5-minute candles from the Raydium FARTCOIN/SOL pool (Bzc9NZf…5iiw) start the clock. The same decide() the keeper runs in production is used." },
    { t: "Replay time 20:55", title: "Odds cross 15%", body: "Price has fallen far enough that the blended 5-minute σ says there is a 51.5% chance of touching liquidation within 60 minutes (limit 15%). Health is still above the trigger, but the odds rule fires. The engine sizes 16.48 dUSDT to cut the odds to 7.5%." },
    { t: "+~45 s", title: "First real top-up lands", body: "Test USDC leaves kedge-reserve.testnet, Tidepool settles the NEAR Intent, dUSDT is paid on Solana devnet, and the keeper deposits it into the demo Velocity account as a deposit-only delegate. Four explorer links, one per hop.", topUp: FARTCOIN_REPLAY_TOPUPS[0] },
    { t: "Replay time 21:10", title: "The unguarded position is liquidated", body: "At $0.4448 the 50 dUSDT margin is gone. This is the red 'without Kedge' line on the replay chart. The guarded position is still open: margin is now 66.45 after the first top-up." },
    { t: "21:10–21:25", title: "Three more top-ups, same path", body: "Odds spike again (55.5%, then 26.8%, then 20.7%). The keeper sizes 21.78, 10.77 and 7.40 dUSDT, each capped by max per top-up, and each one is a real testnet transfer with receipts.", topUps: FARTCOIN_REPLAY_TOPUPS.slice(1) },
    { t: "End of window", title: "Guarded position survives", body: `Price finishes the window around $0.35. Four top-ups, ${spent.toFixed(2)} dUSDT spent, health recovered. Every hop is on chain and is what GET /api/verify checks.` },
  ];
  return {
    kind: "demo",
    executedLive: false,
    demoOutput: true,
    title: "FARTCOIN, 10 Oct 2025 — guarded vs unguarded, with real testnet top-ups",
    scenario: "fartcoin-2025-10-10",
    ranAt: "2026-12-01T17:28:00Z",
    note: "Historical CoinGecko 5-minute Raydium candles. The four top-ups in this story are real Solana devnet and NEAR testnet transactions from a live replay on 1 Dec 2026. Later EVM-source top-ups are cataloged at GET /api/verify. Calling this endpoint does not execute a new top-up and does not start a replay.",
    outcome: { unguarded: "liquidated", unguardedAt: "2025-10-10T21:10:00Z", unguardedPrice: 0.4448, guarded: "survived", topUps: FARTCOIN_REPLAY_TOPUPS.length, spent, endPrice: 0.3463, endMargin: 106.33, endHealth: 88.8 },
    story,
    topUps: FARTCOIN_REPLAY_TOPUPS,
  };
});

export const GET = POST;
