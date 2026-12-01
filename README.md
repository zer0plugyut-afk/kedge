<p align="center"><img src="docs/shots/landing-light.png" alt="Kedge landing: long-tail perps liquidate in minutes, Kedge gets margin there first" width="760"></p>

# Kedge

Long-tail perps can fall 20% in an hour. At 5× that's the whole margin, and your spare USDC is often on another chain. **Kedge is a liquidation guard:** it reads CoinGecko price, volatility, Solana pool depth and trades, and Phoenix funding every 15 seconds, and when the odds of liquidation climb it pulls USDC through NEAR Intents (on testnet, [Tidepool](https://www.usetidepool.tech)) and deposits it as margin — as a deposit-only delegate.

- **Live app:** https://kedge-production.up.railway.app
- **30 seconds:** open the live app (you're on the public demo account) → Replay a crash → watch the 10 Oct 2025 FARTCOIN long get liquidated without the guard and survive with it, with four real testnet receipts.
- **For agents:** [llms.txt](https://kedge-production.up.railway.app/llms.txt) · [AGENTS.md](AGENTS.md) · `KEDGE_URL=https://kedge-production.up.railway.app node scripts/agent-check.mjs`

Testnet only. Data by [CoinGecko API](https://www.coingecko.com/en/api).

## Contents

- [What it is](#what-it-is)
- [Hackathon](#hackathon)
- [Judging-criteria map](#judging-criteria-map)
- [How CoinGecko API is used](#how-coingecko-api-is-used)
- [How Solana is used](#how-solana-is-used)
- [Architecture](#architecture)
- [What's real, what's simulated](#whats-real-whats-simulated)
- [Verified on testnet](#verified-on-testnet)
- [API for agents](#api-for-agents)
- [Run it yourself](#run-it-yourself)
- [Screenshots](#screenshots)
- [Attribution](#attribution)

## What it is

A trader on a memecoin or new-listing perp cannot reliably top up margin by hand when the pool moves. Kedge watches the position and, if health or liquidation odds cross the line the trader set, adds margin automatically — capped, logged, and reversible (revoke the delegate in one transaction).

| | |
| --- | --- |
| **Guard** | Every 15 s: health, liquidation price, and the odds of touching it within an hour. σ is scaled up for thin or fast-moving Orca / Meteora / Raydium pools, and for a burst of sells on the lead pool. |
| **Top-up** | Built for NEAR Intents. On testnet: USDC on NEAR → [Tidepool](https://www.usetidepool.tech) → dUSDT on Solana devnet → Velocity deposit, ~30–60 s, four receipts. |
| **Log** | Every decision keeps its CoinGecko inputs; every top-up keeps its transactions. |
| **Replay / backtest** | 5-minute pool candles through a recorded crash, or up to years of CoinGecko history (hourly to 90 days, daily beyond, as far as CoinGecko keeps it — BTC daily OHLC from 2013, SOL from 2020). |
| **Phoenix watch** | Read-only mainnet margin, priced by CoinGecko. |
| **CoinGecko data** | A live panel of which endpoint feeds which decision, with numbers from this cycle: `/app/data`. |

## Hackathon

Built for **Superteam × CoinGecko "Long Tail" — Trading & Financial Markets with CoinGecko Data** (1–15 Dec 2026).

The track asks for tools that help traders **manage positions** on Solana, with **the numbers right and the risk visible**. Kedge is a risk dashboard plus an execution path: CoinGecko data decides when and how much to add; Solana holds the account, the delegate constraint, and the deposit.

This is a new project, started 1 Dec 2026. The repo stays private until submission, when it must be made public.

## Judging-criteria map

| Criterion (from the listing) | How Kedge meets it |
| --- | --- |
| **Usefulness** — a real problem for a specific user, something they'd use next week | A perp trader on a long-tail market who cannot sit on the book. Caps, a revoke button, and a deposit-only delegate are the product, not a dashboard of prices. |
| **CoinGecko data at work** — the data drives the product, and it's used well | Price, 5-minute σ, pool depth, pool trades and Phoenix funding all go into `decide()`. Charts and backtests use onchain OHLCV and `/ohlc` / `market_chart/range` (including history as far as CoinGecko keeps it (BTC daily OHLC from 2013, SOL from 2020)). Live map: [`/app/data`](https://kedge-production.up.railway.app/app/data). |
| **Execution** — works end to end, a judge can run it from the README | Live app, this README, `.env.example`, `npm test` (12 tests on the pure engine), `node scripts/agent-check.mjs` and `scripts/agent-demo.mjs`. |
| **Solana integration** — onchain data, wallets, programs | Wallet Standard connect; server-built v0 transactions; Velocity devnet account, faucet, delegate and deposit; browser never talks to an RPC. |
| **Design and demo** — clear UX and a clear 3-minute story | Landing, frosted sidebar, light/dark, the crash replay with receipts. Demo outline is in the submission notes; the shortest path is Replay a crash. |
| **This track's lens: are the numbers right, and is the risk handled?** | Health, liq price and odds are derived in `src/lib/risk/engine.ts` (tested). Every log line stores the inputs so a number can be recomputed. Risk handled: caps, cooldown, reserve check, deposit-only delegate, revoke, and honest labels for paper positions and shadow/replay. |

## How CoinGecko API is used

All calls go through `src/server/coingecko.ts`: **Pro base** `https://pro-api.coingecko.com/api/v3`, header **`x-cg-pro-api-key`**, server-side cache shared by the keeper and every page. The browser never holds the key or talks to CoinGecko. Live inventory: [`GET /api/coingecko`](https://kedge-production.up.railway.app/api/coingecko) and the [CoinGecko data page](https://kedge-production.up.railway.app/app/data).

| Endpoint | Used for |
| --- | --- |
| `/simple/price` | Live price → equity, health, distance to liquidation (cached 10 s, keeper every 15 s) |
| `/coins/{id}/market_chart?days=1` | 5-minute closes → σ per √minute, blended with the last 30 minutes |
| `/coins/{id}/market_chart/range` | Backtests. Hourly for 2–90 days, daily above 90 days (as far as CoinGecko keeps it — BTC daily OHLC from 2013, SOL from 2020) |
| `/coins/{id}/ohlc` and `/ohlc/range` | 30-day / 1-year / max charts (OHLC, not close-only) |
| `/onchain/networks/solana/tokens/{mint}/pools` | Orca / Meteora / Raydium depth → grade A–D → σ multiplier; spoofed pools dropped |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | 5-minute DEX candles for the 24h chart and crash replays |
| `/onchain/networks/solana/pools/{pool}/trades` | 15-minute net buy/sell on the lead pool; a net sell ≥ 3% of reserve bumps σ |
| `/derivatives/exchanges/phoenix` | Funding rate and open interest per market |

WebSocket is **not** used. A 15-second keeper already shares a 10-second REST cache; a socket would not change a decision and would add a second live connection on a single Railway replica.

## How Solana is used

- **Velocity** (Drift v2 fork on Solana devnet, program `vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P`) holds the account and dUSDT collateral. Setup is one v0 transaction: ATA, faucet mint, init, deposit, set Kedge's keeper as **delegate**.
- The keeper deposits top-ups with Velocity's delegate-authorized `deposit`. The program refuses a delegate's withdrawals ([proof](https://explorer.solana.com/tx/2hfTH9rgLAykRTVpcCdq7LEHkMaQ8RFsGg1y6oDBeTcVsrrmyLyk7kfRmvVsC68MZMSnHhgb2sMEVqKBgp3ENYvN?cluster=devnet)).
- Tidepool pays dUSDT on Solana devnet to the keeper; the next transaction deposits it.
- Wallets: Solana Wallet Standard. The server builds unsigned transactions and relays signed ones (`/api/tx/send`). The browser never has an RPC URL.
- Phoenix (mainnet) is read through its public API for the watch page and for long-tail margin specs.

## Architecture

```mermaid
flowchart LR
  CG[CoinGecko Pro API] -->|price, σ, pools, trades, funding, OHLC| API[Kedge server]
  API -->|every 15s decide| K[Keeper]
  K -->|quote, pay, wait| TP[Tidepool / NEAR Intents testnet]
  TP -->|dUSDT on Solana devnet| K
  K -->|deposit as delegate| V[Velocity devnet]
  W[Wallet] -->|signs setup / revoke| API
  W -.->|never talks to CoinGecko or an RPC| X[ ]
```

```
src/lib/risk/      pure engine: health, liq price, odds, sizing, decide(); backtest (node:test)
src/server/        CoinGecko client + cache, phoenix, velocity, solana, near, tidepool, keeper, top-up queue, SQLite
src/app/api/       JSON routes (the only thing the browser talks to)
src/app/app/       Overview, Positions, Guard, Log, Replay, Backtest, Phoenix, CoinGecko data, Docs, Faucet
scripts/           agent-demo.mjs (throwaway wallet, full flow) and agent-check.mjs (hits every agent endpoint)
```

The keeper starts from `instrumentation.ts` and logs a decision when its action changes (heartbeat every 30 min). Top-ups run through a single queue.

## What's real, what's simulated

| Piece | Status |
| --- | --- |
| CoinGecko data | Real, live Pro API |
| Velocity account, collateral, delegate | Real, Solana devnet |
| Top-ups (NEAR → Tidepool → Solana → Velocity) | Real testnet transactions |
| Positions | **Paper**: opened at the live CoinGecko price, margined by real Velocity collateral. Velocity devnet refuses fills because its oracle is ~46 days stale ([proof](https://explorer.solana.com/tx/2FBaC8sjxqMZrp6Kzz3KpE2fVGuT1ysKiePomGJkTTh2Tb48Zrcvpz65Nz8PoqozhWxhfG81ZKqELrEz6sPQMniN?cluster=devnet)) |
| Shadow price | Simulated on request, labelled |
| Crash replay | Historical CoinGecko candles; top-ups real or simulated, labelled |
| Backtest | Historical closes, bridging modelled as a one-bar delay |
| Source-chain allowance | Custodial testnet reserve (`kedge-reserve.testnet`); caps enforced by the keeper. Mainnet design: funds stay in the user's wallet behind a cap |
| Base Sepolia source | Not live; NEAR testnet only |
| WebSocket | Not used (see above) |

Paper trading is explicitly allowed by the hackathon FAQ ("Mainnet or devnet? Either. Paper trading is fine as well.").

## Verified on testnet

A live replay of FARTCOIN on 10 Oct 2025, on the production app, 1 Dec 2026: unguarded liquidated at $0.4448; guarded survived after four real top-ups totalling 56.43 dUSDT. Full receipts are in `POST /api/demo/run` and are re-checked on chain by `GET /api/verify`.

Velocity deposits from that run:

- [3SQhaRx…](https://explorer.solana.com/tx/3SQhaRxSCdHHbK6qfcb3hckAtHehYxsCVDMYZApB89aJYH1wach79fo8gRYcpoEDaEPikYpHRybSf8a313phHF1u?cluster=devnet)
- [3jUDpmq…](https://explorer.solana.com/tx/3jUDpmqUB7BfhXFBb2QJASUNE9Rhdj4tBrF3BD9UVcTYgLxMFNi6suLmWx3v5hYyTLFCHgp6XD9mQBJhhVLXoC3W?cluster=devnet)
- [5pA9Z88…](https://explorer.solana.com/tx/5pA9Z88ZeYKUeXZLKG7U4ZBe32pUTYaNMRkHy6pEa3V21xPe3MrYYquJZ4h3hyqrv4Jv8bx85TdgjLXKwDdTdaH3?cluster=devnet)
- [4VAYHvH…](https://explorer.solana.com/tx/4VAYHvHkioYb8j2foGDWidJbaNFqMTwC4WUSasnED5tc5z8EPBmrSAYpfRCTmH182pJv6zWhur3atJGejRSyi4cj?cluster=devnet)

## API for agents

No key needed to read. Base: `https://kedge-production.up.railway.app`.

```bash
curl -s $H/api/health
curl -s $H/api/coingecko                  # endpoints, cache, live numbers
curl -s $H/api/coingecko/signals?market=FARTCOIN
curl -s "$H/api/coingecko/ohlc?market=SOL&days=max"
curl -s $H/api/coingecko/trades?market=FARTCOIN
curl -s $H/api/risk/FARTCOIN              # live decision on a standard 5× long
curl -s -X POST $H/api/demo/run           # narrated crash + real tx links (does not move funds)
curl -s $H/api/verify                     # re-reads those txs on chain
```

`KEDGE_URL=$H node scripts/agent-check.mjs` runs all of the above. A throwaway wallet through faucet → setup → guard → position is `node scripts/agent-demo.mjs`. Full reference: [llms.txt](public/llms.txt) and [AGENTS.md](AGENTS.md).

## Run it yourself

```bash
cp .env.example .env.local   # COINGECKO_API_KEY, keeper/demo keys, NEAR reserve
npm install
npm test && npm run typecheck
npm run dev                  # http://localhost:3000
```

Needs Node 24 (`node:sqlite`). The NEAR reserve needs Tidepool test USDC; the keeper needs devnet SOL. Never commit keys.

## Screenshots

| Landing | App (demo account) |
| --- | --- |
| [![Landing](docs/shots/landing-light.png)](docs/shots/landing-light.png) | [![App](docs/shots/app-light.png)](docs/shots/app-light.png) |
| [![CoinGecko data](docs/shots/coingecko-data-light.png)](docs/shots/coingecko-data-light.png) | [![Replay (10 Oct crash, real receipts)](docs/shots/replay-dark.png)](docs/shots/replay-dark.png) |
| [![Docs](docs/shots/docs-light.png)](docs/shots/docs-light.png) | |

## Attribution

Data by [CoinGecko API](https://www.coingecko.com/en/api). Cross-chain top-ups are built for NEAR Intents and, on testnet, run on [Tidepool](https://www.usetidepool.tech), a free testnet version of NEAR Intents. Perps on [Velocity](https://docs.velocity.exchange) devnet; Phoenix data from Phoenix's public API. Not financial advice.
