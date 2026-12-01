<p align="center"><img src="public/og.png" alt="Kedge" width="760"></p>

# Kedge

**Long-tail perps liquidate in minutes. Kedge gets margin there first.**

A liquidation guard for memecoin and new-listing perps on Solana. Kedge reads CoinGecko price, volatility and Solana pool depth every 15 seconds; when the odds of liquidation climb, it pulls USDC from another chain through NEAR Intents and lands it as margin in your Velocity account, acting as a deposit-only delegate. On testnet that top-up runs on [Tidepool](https://www.usetidepool.tech), a free testnet version of NEAR Intents.

- **Live app:** https://kedge-production.up.railway.app
- **Docs (how it works, what's simulated):** https://kedge-production.up.railway.app/app/docs
- **For agents:** [AGENTS.md](AGENTS.md) · [https://kedge-production.up.railway.app/llms.txt](https://kedge-production.up.railway.app/llms.txt)

## Contents

- [Quick start](#quick-start)
- [Hackathon](#hackathon)
- [What it does](#what-it-does)
- [How CoinGecko API is used](#how-coingecko-api-is-used)
- [How Solana is used](#how-solana-is-used)
- [The cross-chain top-up](#the-cross-chain-top-up)
- [Trust model](#trust-model)
- [What's real, what's simulated](#whats-real-whats-simulated)
- [Verified on testnet](#verified-on-testnet)
- [API](#api)
- [Architecture](#architecture)
- [Run it yourself](#run-it-yourself)
- [Attribution](#attribution)

## Quick start

1. Open https://kedge-production.up.railway.app. You land on the **public demo account**: a real Velocity devnet account with Kedge as its delegate and a guarded FARTCOIN long.
2. **Replay a crash** (sidebar): the 10 Oct 2025 FARTCOIN and SOL crashes on real 5-minute CoinGecko pool candles, unguarded vs guarded, side by side.
3. **Connect** Phantom or Solflare (devnet) → **Faucet** → **Set up guard** (one transaction: account, deposit, delegate) → **Open position**.
4. Read every decision and receipt in the **Decision log**.

Or as an agent, no browser: `KEDGE_URL=https://kedge-production.up.railway.app node scripts/agent-demo.mjs` ([details](AGENTS.md#try-it-as-an-agent)).

## Hackathon

Built for **Superteam × CoinGecko "Long Tail" hackathon — Trading track**.

The long tail is where perps are most dangerous: thin pools, 10–30% candles, oracles that gap. Kedge is a trading tool for exactly that tail: it turns CoinGecko's on-chain pool data and volatility into a liquidation-odds signal, then acts on it with real cross-chain money movement instead of a push notification.

## What it does

| | |
| --- | --- |
| **Guard** | Every 15 s: health, liquidation price, and the odds of touching it within your horizon. Tops up when health < trigger or odds > limit, sized to restore your target health and halve the odds, within your caps. |
| **Top up cross-chain** | Built for NEAR Intents. On testnet: NEAR USDC → [Tidepool](https://www.usetidepool.tech) → Solana devnet dUSDT → Velocity deposit, ~30–60 s, four receipts. |
| **Decision log** | Every decision with all its inputs; every top-up with its transactions. |
| **Replay a crash** | Historical 5-minute CoinGecko pool candles through the same engine; optional real top-ups during the replay. |
| **Backtest** | 60 days of hourly CoinGecko history: liquidations with and without the guard, spend per save, false alarms. |
| **Phoenix watch** | Read-only margin of any Phoenix (mainnet) trader, priced by CoinGecko. |

## How CoinGecko API is used

All calls go through `src/server/coingecko.ts` (Pro API, `x-cg-pro-api-key`, server-side cache shared by every user).

| Endpoint | Used for |
| --- | --- |
| `/simple/price` | Live price for health, equity and distance to liquidation (every keeper cycle) |
| `/coins/{id}/market_chart?days=1` | 5-minute closes → σ per √minute, blended with the last 30 minutes so a crash is felt immediately |
| `/onchain/networks/solana/tokens/{mint}/pools` | Orca / Meteora / Raydium pools where the token is the base: depth → liquidity grade A–D → volatility multiplier; 1 h pool moves; DEX price gap. Spoofed pools (fake reserves, no volume) are filtered out |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute?aggregate=5` | Candles on every chart and the crash replays (back to Oct 2025) |
| `/coins/{id}/market_chart/range` | Hourly history for backtests |
| `/derivatives/exchanges/phoenix` | Funding rate and open interest per market |

## How Solana is used

- **Velocity** (a Drift v2 fork on Solana devnet, program `vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P`) holds the user's account and dUSDT collateral. Setup is one v0 transaction built by the server and signed by the wallet: create ATA, mint dUSDT from Velocity's faucet, initialize the user account, deposit, and set Kedge's keeper as **delegate**.
- The keeper deposits top-ups with Velocity's delegate-authorized `deposit`. The program refuses a delegate's withdrawals.
- The top-up is built for NEAR Intents. On testnet it runs on [Tidepool](https://www.usetidepool.tech), a free testnet version of NEAR Intents, which pays dUSDT on Solana devnet to the keeper; the keeper deposits it in the next transaction.
- Wallets: Solana Wallet Standard (Phantom, Solflare, Backpack). The browser never touches an RPC; the server builds unsigned transactions and relays signed ones.
- Phoenix (mainnet) is read through its public API for the Phoenix watch page and for long-tail margin specs.

## The cross-chain top-up

Built for NEAR Intents. On testnet the swap runs on [Tidepool](https://www.usetidepool.tech), a free testnet version of NEAR Intents.

```
CoinGecko ──► keeper decides ──► Tidepool quote ──► NEAR testnet: reserve pays USDC to the deposit address
                                                     │
                                                     ▼
          Velocity deposit (as delegate) ◄── keeper ◄── Tidepool settles: dUSDT paid on Solana devnet
```

Each step is stored with its explorer link: Tidepool status record → NEAR tx → NEAR settlement + Solana payout → Solana deposit.

## Trust model

- **Deposit-only delegate.** Kedge can add collateral to your Velocity account. It can't withdraw (program-enforced; [refused withdraw](https://explorer.solana.com/tx/2hfTH9rgLAykRTVpcCdq7LEHkMaQ8RFsGg1y6oDBeTcVsrrmyLyk7kfRmvVsC68MZMSnHhgb2sMEVqKBgp3ENYvN?cluster=devnet)). It never places orders.
- **Capped allowance.** Max per top-up (≤ 50) and rolling 24 h cap (≤ 200), checked before every quote. On testnet one shared Kedge reserve (`kedge-reserve.testnet`) pays, with your caps enforced by the keeper. The mainnet design keeps funds in your wallet behind an exact-cap ERC-20 `approve` or a NEAR function-call key.
- **Revoke** any time in Guard → Access (one transaction sets the delegate to none).

## What's real, what's simulated

| Piece | Status |
| --- | --- |
| CoinGecko data | Real, live Pro API |
| Velocity account, collateral, delegate | Real, Solana devnet |
| Top-ups (NEAR → Tidepool → Solana → Velocity) | Real testnet transactions |
| Positions | **Paper**: opened at the live CoinGecko price, margined by real Velocity collateral. Velocity devnet refuses fills because its oracle is ~46 days stale ([proof](https://explorer.solana.com/tx/2FBaC8sjxqMZrp6Kzz3KpE2fVGuT1ysKiePomGJkTTh2Tb48Zrcvpz65Nz8PoqozhWxhfG81ZKqELrEz6sPQMniN?cluster=devnet)) |
| Shadow price | Simulated on request (shifts the price the keeper sees), labelled |
| Crash replay | Historical prices; top-ups real or simulated, labelled |
| Backtest | Hourly history, no bridging fees |
| Source-chain allowance | Custodial testnet reserve (see Trust model) |
| Base Sepolia source | Not live; NEAR testnet only |

## Verified on testnet

A fresh wallet through the API, keeper-triggered (shadow −29%), 31 s end to end:

| Step | Tx |
| --- | --- |
| Faucet | [4iMRfB…FSnk](https://explorer.solana.com/tx/4iMRfBMr2Srbs9kdUp3RgZzzJ4DoFe9KnozEW9dPjMMzJMAN967BLiiGhr4VbjpVfsHLsSdSm3NKaufvzsUaFSnk?cluster=devnet) |
| Setup (account + deposit + delegate) | [3vuTEZ…iVN](https://explorer.solana.com/tx/3vuTEZiH7NGed2u4PTMr1Jq8N9Boc2QcFN4UgA6bEPmtdjD6nqcuk66Pkz2esWgWZWwhT6tzfgrPB9Ug8aS78iVN?cluster=devnet) |
| NEAR payment | [HdviRe…DvyX](https://testnet.nearblocks.io/txns/HdviReVBZ1JjH8JZafXAFwpqEUe6f1ihLjZwQg8UDvyX) |
| Intent settled | [GhCpaa…YsdN](https://testnet.nearblocks.io/txns/GhCpaaMuDvN3RjT9ywrPozAWZmCP4B3cFnohfeBiYsdN) |
| Solana payout | [4cnagU…i2N](https://explorer.solana.com/tx/4cnagUubfFtXpvZeacQRFHWemnyDs9NYPoXVAJrWR5x2zgH8m8SeSKTnsUu9c6b59VwTXFu5Fvpew2af4D6rvi2N?cluster=devnet) |
| Velocity deposit as delegate | [5Pusx1…TJ3](https://explorer.solana.com/tx/5Pusx1wkbuzdALsBvLCTpxaZa5ZHbDc1w4XY5Tykjgd4msGDGVFuQdzXmYsAX8VeNT8BRpRKGcBQ9J4uzwfwVTJ3?cluster=devnet) |

## API

Read: `GET /api/status`, `/api/markets`, `/api/candles?market=`, `/api/account/{wallet}`, `/api/log/{wallet}`, `/api/backtest`, `/api/replay`, `/api/phoenix/{authority}`.
Write: `POST /api/faucet`, `/api/tx/{setup,delegate,deposit,send}`, `/api/guard` and `/api/positions` (wallet-signed messages), `/api/replay`.
Full reference: [llms.txt](public/llms.txt).

## Architecture

```
src/lib/risk/      pure engine: health, liquidation price, touch odds, sizing, decide(); backtest (node:test)
src/server/        coingecko, phoenix, velocity, solana, near, tidepool, keeper loop, top-up queue, SQLite store
src/app/api/       JSON routes (the only thing the browser talks to)
src/app/app/       Overview, Positions, Guard, Decision log, Replay, Backtest, Phoenix watch, Docs, Faucet
```

The keeper starts from `instrumentation.ts`, runs every 15 s, and logs a decision when its action changes (heartbeat every 30 min). Top-ups run through a single queue.

## Run it yourself

```bash
cp .env.example .env.local   # fill in COINGECKO_API_KEY, keeper/demo keys, NEAR reserve
npm install
npm run dev                  # http://localhost:3000
npm test && npm run typecheck
```

Needs Node 24. The NEAR reserve needs Tidepool test USDC (`usdc.tidepool-sandbox.testnet`); the keeper needs devnet SOL.

## Attribution

Data by [CoinGecko API](https://www.coingecko.com/en/api). Cross-chain top-ups are built for NEAR Intents and, on testnet, run on [Tidepool](https://www.usetidepool.tech), a free testnet version of NEAR Intents. Perps on [Velocity](https://docs.velocity.exchange) devnet; Phoenix data from Phoenix's public API. Not financial advice.
