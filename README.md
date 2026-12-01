<p align="center"><img src="docs/shots/landing-top-light.png" alt="Kedge landing (light): long-tail perps liquidate in minutes, Kedge gets margin there first. Live on Velocity devnet, with testnet top-ups from multiple chains." width="760"></p>

# Kedge

Long-tail perps can fall 20% in an hour. At 5× that's the whole margin, and your spare USDC is often on another chain. **Kedge is a liquidation guard** for [Velocity](https://docs.velocity.exchange) (a Solana perp DEX, forked from Drift): it reads CoinGecko — not just a price, but the aggregate USD price versus each Orca, Meteora and Raydium pool, pool depth, 15-minute trade flow, OHLC-history volatility, and [Phoenix](https://docs.phoenix.trade) funding — every 15 seconds, and when the odds of liquidation climb it pulls USDC from your wallet — **your funds, your wallet, one capped signature** — through NEAR Intents (on testnet, [Tidepool](https://www.usetidepool.tech)) and deposits it as margin — as a deposit-only delegate. You approve a cap once in any injected EVM wallet (Ethereum, Base or Arbitrum Sepolia for now); while you are away the keeper can only pull up to that cap and your daily limit, into your Velocity account, and can never withdraw. The shared testnet reserve is a labelled demo/testnet fallback.

- **30 seconds:** after `npm run dev`, open the app (you're on the public demo account) → Replay a crash → watch the 10 Oct 2025 FARTCOIN long get liquidated without the guard and survive with it, with four real testnet receipts.
- **For agents:** [llms.txt](public/llms.txt) · [AGENTS.md](AGENTS.md) · `KEDGE_URL=http://localhost:3000 node scripts/agent-check.mjs`

Testnet only. Data provided by [CoinGecko](https://www.coingecko.com/en/api?utm_source=kedge&utm_medium=referral).

<p><img src="public/brand/coingecko-lockup-light.svg" alt="CoinGecko" height="22"></p>

## Contents

- [What it is](#what-it-is)
- [On mainnet](#on-mainnet)
  - [How the guard account works](#how-the-guard-account-works)
  - [Flash Trade (devnet)](#flash-trade-devnet)
- [Hackathon](#hackathon)
- [Judging-criteria map](#judging-criteria-map)
- [How CoinGecko API is used](#how-coingecko-api-is-used)
- [How Solana is used](#how-solana-is-used)
- [Supported venues](#supported-venues)
- [Mainnet path](#mainnet-path)
- [Architecture](#architecture)
- [Code structure](#code-structure)
- [What's real, what's simulated](#whats-real-whats-simulated)
- [Verified on testnet](#verified-on-testnet)
- [API for agents](#api-for-agents)
- [Run it yourself](#run-it-yourself)
- [Attribution](#attribution)

## What it is

A trader on a memecoin or new-listing perp cannot reliably top up margin by hand when the pool moves. Kedge watches the position and, if health or liquidation odds cross the line the trader set, adds margin automatically — capped, logged, and reversible (revoke the delegate in one transaction).

One keeper serves every user. It is a single process that, every 15 seconds, reads CoinGecko once per market and then walks each open position. Guard settings, caps, daily budget and the decision log are **per wallet**. When a top-up fires, the dUSDT is deposited only into **that user's** Velocity account (deposit-only delegate). Another user's account is never credited, and one user's caps never apply to someone else.

| | |
| --- | --- |
| **Guard** | Every 15 s: health, liquidation price, and the odds of touching it within an hour. σ is scaled up for thin or fast-moving Orca / Meteora / Raydium pools, and for a burst of sells on the lead pool. |
| **Top-up** | **Your funds, your wallet, one capped signature.** Approve a cap in any injected EVM wallet (Ethereum / Base / Arbitrum Sepolia); while you are away the keeper `transferFrom`s up to that cap and your daily limit. [Tidepool](https://www.usetidepool.tech) routes test USDC → dUSDT on Solana devnet → Velocity deposit, ~30–60 s, receipts on every hop. The shared testnet reserve is a labelled demo/testnet fallback. |
| **Log** | Per user: every decision keeps its CoinGecko inputs; every top-up keeps its transactions. |
| **Replay / backtest** | 5-minute pool candles through a recorded crash, or up to years of CoinGecko history (hourly to 90 days, daily beyond, as far as CoinGecko keeps it — BTC daily OHLC from 2013, SOL from 2020). |
| **Phoenix watch** | [Phoenix](https://docs.phoenix.trade) is a Solana perp DEX (mainnet only). Kedge watches it read-only, priced by CoinGecko, and shows how the [mainnet guard program](#on-mainnet) would top it up. |
| **CoinGecko data** | A live panel of which endpoint feeds which decision, with numbers from this cycle: `/app/data`. |


<p align="center"><img src="docs/shots/app.png" alt="Kedge overview on the demo account: a guarded FARTCOIN long, live CoinGecko price, health, liquidation odds, and the markets table" width="760"></p>

<p align="center"><img src="docs/shots/walkthrough.png" alt="First-time walkthrough after connecting a wallet: a Velocity account is owned by you, and Set up guard creates it unless one already exists" width="760"></p>

<p align="center"><img src="docs/shots/landing-top.png" alt="Kedge landing in dark mode, with the same hero and live keeper stats" width="760"></p>

| Decision log (light) | Decision log (dark) |
| --- | --- |
| [![Decision log, light](docs/shots/log-light.png)](docs/shots/log-light.png) | [![Decision log, dark](docs/shots/log-dark.png)](docs/shots/log-dark.png) |


## On mainnet

**Testnet today:** [Velocity](https://docs.velocity.exchange) runs the hands-free guard on Solana devnet, using Velocity's own deposit-only delegate. **On mainnet,** [Phoenix](https://docs.phoenix.trade) is guarded through Kedge's own Solana program, [`programs/kedge-phoenix-guard`](programs/kedge-phoenix-guard). Phoenix has **no devnet or testnet**, so the program is tested locally with LiteSVM against Phoenix's real programs and official Rise test fixture. It is **not deployed**: a mainnet launch needs an audit and real funds.

How a trader moves under the guard:

1. **Open a guard (one signature).** The program creates a guard for your wallet and registers a new Phoenix trader account owned by a program address (PDA) that only the guard can sign for. In the same transaction it makes **your wallet the Phoenix position authority**, so you keep trading from your own wallet. Phoenix doesn't let an existing trader account change owner, so you move margin over: withdraw from your old account into the guard vault, then open positions on the guarded account. Phoenix's own onboarding still applies to it.
2. **Fund the vault and set caps.** Send USDC to the guard vault with a plain transfer. Set a per-top-up cap and a daily cap.
3. **The keeper tops up.** When the odds climb, the keeper calls `keeper_deposit`, which moves USDC from your vault through Ember into your Phoenix margin, within your caps.
4. **You stay in control.** Only your signature can withdraw, and withdrawals only go to a USDC account you own. You can change caps, revoke or rotate the keeper, or close the guard at any time.

| The keeper can | The keeper can't |
| --- | --- |
| Top up your Phoenix margin from your guard vault, within the per-top-up and daily caps | Withdraw: the guard requires your signature, and Phoenix itself refuses the keeper (`Incorrect authority`) |
| | Trade: the program has no trade instruction, and Phoenix refuses the keeper's orders |
| | Change caps, swap the keeper, close the guard, or send funds anywhere but your own account |

Every row above is checked by a test (`cargo test` in the program folder; see its [README](programs/kedge-phoenix-guard/README.md)).

### How the guard account works

Each user gets two program-derived addresses (PDAs) under the guard program. No one holds a private key for either:

| Account | Seeds | Owned by | Holds |
| --- | --- | --- | --- |
| **Guard state** | `["guard", user]` | The guard program | The user, the keeper's key, `keeper_enabled`, the per-top-up cap (`max_topup`), the daily cap (`daily_cap`), the current UTC day, `spent_today` and a running total |
| **Authority** | `["authority", user]` | The guard program (only it can sign for this address, and only inside the instructions below) | The Phoenix trader wallet. It owns the Phoenix trader account (`["trader", authority, [0, 0]]` under Phoenix), the **guard vault** (its USDC token account) and its Phoenix collateral token account |

Phoenix records the authority PDA as the trader account's owner and **your wallet as its position authority**, so trading needs your signature and the keeper can't trade.

| Instruction | Who may sign | What it does |
| --- | --- | --- |
| `init(keeper, max_topup, daily_cap)` | You | Creates the guard state, registers the Phoenix trader account for the authority PDA, and makes your wallet the position authority |
| `keeper_deposit(amount)` | The keeper named in the guard, only while enabled | Checks both caps, then moves USDC from the vault through Ember into your Phoenix margin. Its only destination is your own Phoenix account |
| `user_withdraw(phoenix, ember, vault)` | You | Phoenix withdraw, Ember unwrap, then vault → a USDC account **you own** (owner and mint are checked). This is the exit path: take everything back at any time, keeper or not |
| `set_limits(max_topup, daily_cap)` | You | Change the caps (`0 < max_topup ≤ daily_cap`) |
| `set_keeper(keeper, enabled)` | You | Rotate the keeper, or **revoke** it (`enabled = false`). A revoked keeper's deposits fail |
| `close` | You | Closes the guard state once the vault is empty, and refunds the rent |

**Caps.** Each `keeper_deposit` must be ≤ `max_topup`, and the day's total ≤ `daily_cap`. The day resets at 00:00 UTC. Anything over fails on chain (errors 6002 and 6003), whatever the keeper's server decides.

**Exit.** Revoke the keeper, call `user_withdraw` for the full balance, then `close`. The Phoenix trader account stays with the authority PDA, so `init` can reopen it later.

**Other Solana perp DEXs.** One is now on devnet; the other is researched, not built:

| Venue | Public testnet | How a top-up works |
| --- | --- | --- |
| [Flash Trade](https://docs.flash.trade) | **Yes, and Kedge uses it.** Devnet program `FTPP4jEWW1n8s2FEccwVfS9KCPjpndaswg7Nkkuz4ER4`, pool `devnet.1`. Its USDC comes from the public SPL token faucet. | **Added (devnet).** The keeper calls v2 `deposit_direct` (the depositor signs, the owner doesn't) to fund the trader's Flash deposit ledger within the caps. Moving it into a position (`add_collateral_er`) still needs the owner or a session key, so the owner taps **Add to position**. See [Flash Trade (devnet)](#flash-trade-devnet). |
| [Jupiter Perps](https://dev.jup.ag/docs/perps) | No | **Not supported.** Add-collateral is an owner-signed request that Jupiter's keepers execute. Positions are tied to the owner wallet, and the IDL defines a `CPINotAllowed` error. |

### Flash Trade (devnet)

- **Setup:** `@flash_trade/flash-sdk-v2` (IDL and pool config), cluster `devnet`, pool `devnet.1`, rollup RPC `https://devnet-as.magicblock.app`. Code: `src/server/flash-core.ts` (instruction builders and decoders), `src/server/flash.ts` (cached reads, keeper, relay), `src/app/app/flash` (watch page).
- **Watch:** `/app/flash` shows a connected or pasted wallet's Flash positions, margin and deposit ledger. Kedge's server reads them from the base layer and the rollup and caches them for 15 s (`GET /api/flash/{wallet}`). The browser never calls an RPC. Prices are from CoinGecko. Maintenance is size ÷ the custody's max leverage plus the close fee, the rule Flash's SDK uses for liquidation.
- **Keeper:** opt in on the Flash page (a signed message). Every 60 s the keeper runs the same `decide()` with the caps from your Guard. On a top-up it calls `deposit_direct` from its own devnet USDC (minted from the public faucet when low), creating your ledger first if needed. USDC already waiting in your ledger counts toward the amount, so it doesn't keep depositing while it waits for you.
- **The gap, honestly:** ledger USDC isn't margin until it's in a position. `add_collateral_er` needs the owner or a session key, and a Flash session key is scoped to the whole program (it could also close positions or remove collateral), not to one instruction. So Kedge doesn't ask for one. Instead, **Add to position** builds the transaction, your wallet signs it, and Kedge relays it to the rollup, after checking it contains only that instruction.
- **Real devnet run:** the keeper funded the demo wallet's ledger with 5 USDC through `deposit_direct`, and the owner didn't sign ([tx `4bGf2t…`](https://explorer.solana.com/tx/4bGf2tBrXoCV91dHsh2gY3mFEewLkEeEVsZ2qBW3obuH56Pu1JDBTVd6cY1qyZjYRwjD95mNhcRmxybZQXsahT4Y?cluster=devnet)).
- **Limit today:** Flash's devnet program has `allow_open_position` and ungated trading turned off, so `open_position_er` and `add_collateral_er` return `InstructionNotAllowed` for everyone. `npm run flash-check` shows Kedge's `add_collateral_er` passes every account check on the rollup before that refusal. It also confirms Kedge's instructions match the IDL.

## Hackathon

Built for **Superteam × CoinGecko "Long Tail" — Trading & Financial Markets with CoinGecko Data** (1–15 Dec 2026).

The track asks for tools that help traders **manage positions** on Solana, with **the numbers right and the risk visible**. Kedge is a risk dashboard plus an execution path: CoinGecko data decides when and how much to add; Solana holds the account, the delegate constraint, and the deposit.

This is a new project, started 1 Dec 2026. The repo stays private until submission, when it must be made public.

## Judging-criteria map

| Criterion (from the listing) | How Kedge meets it |
| --- | --- |
| **Usefulness** — a real problem for a specific user, something they'd use next week | A perp trader on a long-tail market who cannot sit on the book. Caps, a revoke button, and a deposit-only delegate are the product, not a dashboard of prices. |
| **CoinGecko data at work** — the data drives the product, and it's used well | Price, 5-minute σ, pool depth, pool trades and Phoenix funding all go into `decide()`. Charts and backtests use onchain OHLCV and `/ohlc` / `market_chart/range` (including history as far as CoinGecko keeps it (BTC daily OHLC from 2013, SOL from 2020)). Live map: `/app/data`. |
| **Execution** — works end to end, a judge can run it from the README | Live app, this README, `.env.example`, `npm test` (17 tests on the pure engine and Flash math), `npm run flash-check`, `node scripts/agent-check.mjs` and `scripts/agent-demo.mjs`. |
| **Solana integration** — onchain data, wallets, programs | Wallet Standard connect; server-built v0 transactions; Velocity devnet account, faucet, delegate and deposit; browser never talks to an RPC. |
| **Design and demo** — clear UX and a clear 3-minute story | Landing, frosted sidebar, light/dark, the crash replay with receipts. Demo outline is in the submission notes; the shortest path is Replay a crash. |
| **This track's lens: are the numbers right, and is the risk handled?** | Health, liq price and odds are derived in `src/lib/risk/engine.ts` (tested). Every log line stores the inputs so a number can be recomputed. Risk handled: caps, cooldown, reserve check, deposit-only delegate, revoke, and honest labels for paper positions and shadow/replay. |

## How CoinGecko API is used

All calls go through `src/server/coingecko.ts`: **Pro base** `https://pro-api.coingecko.com/api/v3`, header **`x-cg-pro-api-key`**, server-side cache shared by the keeper and every page. The browser never holds the key or talks to CoinGecko. Live inventory: `GET /api/coingecko` and the CoinGecko data page at `/app/data`.

| Endpoint | Used for |
| --- | --- |
| `/simple/price` | Live price → equity, health, distance to liquidation (cached 10 s, keeper every 15 s) |
| `/coins/{id}/market_chart?days=1` | 5-minute closes → σ per √minute, blended with the last 30 minutes |
| `/coins/{id}/market_chart/range` | Backtests. Hourly for 2–90 days, daily above 90 days (as far as CoinGecko keeps it — BTC daily OHLC from 2013, SOL from 2020) |
| `/coins/{id}/ohlc` and `/ohlc/range` | 30-day / 1-year / max charts (OHLC, not close-only) |
| `/onchain/networks/solana/tokens/{mint}/pools` | Orca / Meteora / Raydium depth → grade A–D → σ multiplier; each pool's price vs CoinGecko's aggregate, and cross-pool divergence (a 1% pool disagreement or 1.5% vs aggregate raises σ) |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | 5-minute DEX candles for the 24h chart and crash replays |
| `/onchain/networks/solana/pools/{pool}/trades` | 15-minute net buy/sell on the lead pool; a net sell ≥ 3% of reserve bumps σ |
| `/derivatives/exchanges/phoenix` | Funding rate and open interest per market |

WebSocket is **not** used. A 15-second keeper already shares a 10-second REST cache; a socket would not change a decision and would add a second live connection on a single Railway replica.


<p align="center"><img src="docs/shots/landing-reads-market.png" alt="How Kedge reads the market: five CoinGecko signals as cards feeding decide(), plus individual DEX pool prices versus the aggregate" width="760"></p>

<p align="center"><img src="docs/shots/data.png" alt="CoinGecko data page: which endpoint feeds which decision, with live numbers from this cycle and monospace endpoint paths" width="760"></p>


## How Solana is used

- **Velocity** (Drift v2 fork on Solana devnet, program `vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P`) holds the account and dUSDT collateral. Setup is one v0 transaction: ATA, faucet mint, init, deposit, set Kedge's keeper as **delegate**.
- The keeper deposits top-ups with Velocity's delegate-authorized `deposit`. The program refuses a delegate's withdrawals ([proof](https://explorer.solana.com/tx/2hfTH9rgLAykRTVpcCdq7LEHkMaQ8RFsGg1y6oDBeTcVsrrmyLyk7kfRmvVsC68MZMSnHhgb2sMEVqKBgp3ENYvN?cluster=devnet)).
- Tidepool pays dUSDT on Solana devnet to the keeper; the next transaction deposits it.
- Wallets: Solana Wallet Standard. The server builds unsigned transactions and relays signed ones (`/api/tx/send`). The browser never has an RPC URL.
- Phoenix (mainnet) is read through its public API for the watch page and for long-tail margin specs.
- **Flash Trade** (devnet program `FTPP4jEWW1n8s2FEccwVfS9KCPjpndaswg7Nkkuz4ER4`): the keeper's `deposit_direct` funds a trader's deposit ledger. The owner signs `add_collateral_er`, and Kedge relays it to Flash's MagicBlock rollup.
- `programs/kedge-phoenix-guard` (Rust, Pinocchio, `phoenix-rise` CPI) is the mainnet guard for Phoenix. A PDA owns the trader account, the keeper can only deposit, and only the user can withdraw. It is tested on LiteSVM and not deployed ([On mainnet](#on-mainnet)).


## Supported venues

| Venue | Role in Kedge | Why |
| --- | --- | --- |
| **[Velocity](https://docs.velocity.exchange)** ([app](https://velocity.exchange)) | Trading venue on **Solana devnet**. Account creation, faucet dUSDT, deposit-only delegate, real margin deposits. | A Solana perp DEX, forked from Drift. This is where Kedge executes. Devnet oracle is stale, so positions are paper; deposits are real. |
| **[Phoenix](https://docs.phoenix.trade)** ([app](https://www.phoenix.trade)) | **Read-only** watch of mainnet trader margin and CoinGecko-priced markets. The mainnet guard program is in the repo, tested on LiteSVM, and not deployed. | A Solana perp DEX by Ellipsis Labs. Mainnet only. The app signs nothing and moves nothing on Phoenix. See [On mainnet](#on-mainnet). |
| Drift | Not supported | Paused after the 1 Apr 2026 exploit. Velocity is the fork we use. |
| **[Flash Trade](https://docs.flash.trade)** | Watch and keeper on **Solana devnet** (pool `devnet.1`). The keeper funds your Flash deposit ledger with `deposit_direct`, within your caps. You tap Add to position to move it into a position. | A Solana perp DEX with a public devnet. Adding to a position needs the owner's signature. See [Flash Trade (devnet)](#flash-trade-devnet). |
| Jupiter Perps | Not supported | Owner-signed requests, and CPI looks restricted. See [On mainnet](#on-mainnet). |
| Velocity or Phoenix **mainnet** fills | Not supported | This build stays on testnet / paper. No mainnet spend. |

## Code structure

```
kedge/
├── src/app/                  # Next.js App Router: landing, /app pages, API routes
│   ├── page.tsx              # Landing
│   ├── app/                  # Guarded app (overview, positions, guard, log, replay, backtest, Phoenix watch, Flash watch, CoinGecko data, docs, faucet)
│   └── api/                  # JSON API, including /api/health, /api/chains, /api/coingecko/*, /api/risk, /api/demo/run, /api/verify, /api/mainnet/simulate, /api/flash/{wallet}
├── src/components/           # UI: shell, walkthrough, setup/open modals, charts, CoinGecko/venue marks, source-chain picker
├── src/lib/                  # Shared types, markets, chains catalog, risk engine (pure, tested), verified txs
├── programs/kedge-phoenix-guard/  # Solana program: deposit-only Phoenix guard (Pinocchio + phoenix-rise CPI, LiteSVM tests)
├── src/server/               # Keeper, CoinGecko Pro client, Tidepool, 1Click dry quotes, NEAR/EVM payers, Velocity, Flash, Solana txs
├── public/brand/             # Official CoinGecko, Velocity and Phoenix marks (see SOURCE.txt)
├── public/llms.txt           # Agent-oriented description + curl examples
├── scripts/                  # agent-check.mjs, agent-demo.mjs, flash-check.ts, flash-devnet-topup.ts
├── docs/shots/               # README screenshots
├── AGENTS.md                 # How an agent should operate this repo
└── .env.example
```


## Mainnet path

The in-app **Testnet / Mainnet** switch (top bar, persisted as `kedge:network`) is a **zero-spend dry run**. Kedge never signs or sends a mainnet transaction.

| Piece | Today (read-only, no funds) | A live mainnet build would change to |
| --- | --- | --- |
| Positions | [Phoenix](https://docs.phoenix.trade) public trader state; [Velocity](https://docs.velocity.exchange) mainnet open positions via [data.velocity.exchange](https://data.velocity.exchange) | Same reads, plus a deposit-only delegate on Velocity mainnet (needs the trader's signature and funds) |
| Risk | The same CoinGecko `decide()` engine as testnet | Same engine; Velocity mainnet oracles are live (devnet's are stale, so testnet positions stay paper) |
| Cross-chain quote | Real [NEAR Intents 1Click](https://docs.near-intents.org/api-reference/oneclick/request-a-swap-quote) quote with `dry: true` (USDC on Base, Arbitrum or Ethereum → USDC on Solana; amount, fee, ETA, route; no deposit address) | `dry: false` settlement, then a Solana USDC → Velocity margin deposit |
| Allowance | **Built on testnet:** a per-user capped ERC-20 `approve` from your own EVM wallet; the keeper `transferFrom`s while you are away, only up to the cap and daily limit. The shared testnet reserve is a labelled demo/testnet fallback. | The same design on mainnet is not built, and this app never spends on mainnet. |
| RPC / program | No mainnet sends. Velocity program id is `vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P` on both networks (separate deployments). | Sends would use Solana mainnet-beta RPC |

Agent: `curl -s "$KEDGE_URL/api/mainnet/simulate?trader=<wallet>"` (set `KEDGE_URL` to `http://localhost:3000` or `<your-deploy-url>`). In the app: `/app/mainnet`.

<p align="center"><img src="docs/shots/mainnet.png" alt="Mainnet dry run in the app: the top bar is on Mainnet, the dry-run banner is visible, and nothing is signed, sent, or spent" width="760"></p>

## Architecture

```mermaid
flowchart LR
  CG[CoinGecko Pro API] -->|price, σ, pools, trades, funding, OHLC| API[Kedge server]
  API -->|every 15s decide| K[Keeper]
  SRC[Your EVM wallet, one capped approve] -->|keeper transferFrom| TP[Tidepool / NEAR Intents testnet]
  K -->|quote, wait| TP
  TP -->|dUSDT on Solana devnet| K
  K -->|deposit as delegate| V[Velocity devnet]
  W[Wallet] -->|signs setup / revoke| API
  W -.->|never talks to CoinGecko or an RPC| X[ ]
```

```
src/lib/risk/      pure engine: health, liq price, odds, sizing, decide(); backtest (node:test)
src/server/        CoinGecko client + cache, phoenix, velocity, solana, near, evm, tidepool, keeper, top-up queue, SQLite
src/app/api/       JSON routes (the only thing the browser talks to)
src/app/app/       Overview, Positions, Guard, Log, Replay, Backtest, Phoenix, CoinGecko data, Docs, Faucet
scripts/           agent-demo.mjs (throwaway wallet, full flow) and agent-check.mjs (hits every agent endpoint)
```

The keeper starts from `instrumentation.ts` and logs a decision when its action changes (heartbeat every 30 min). One keeper serves all users: settings, caps, budget and logs are per wallet, and a top-up only ever lands in that user's Velocity account. Top-ups run through a single queue.

## What's real, what's simulated

| Piece | Status |
| --- | --- |
| CoinGecko data | Real, live Pro API |
| Velocity account, collateral, delegate | Real, Solana devnet |
| Top-ups (Tidepool-supported source chain → Tidepool → Solana → Velocity) | Real testnet transactions |
| Positions | **Paper**: opened at the live CoinGecko price, margined by real Velocity collateral. Velocity devnet refuses fills because its oracle is ~46 days stale ([proof](https://explorer.solana.com/tx/2FBaC8sjxqMZrp6Kzz3KpE2fVGuT1ysKiePomGJkTTh2Tb48Zrcvpz65Nz8PoqozhWxhfG81ZKqELrEz6sPQMniN?cluster=devnet)) |
| Shadow price | Simulated on request, labelled |
| Crash replay | Historical CoinGecko candles; top-ups real or simulated, labelled |
| Backtest | Historical closes, bridging modelled as a one-bar delay |
| Source-chain funding | **Your funds, your wallet, one capped signature** (testnet, built). Primary: any injected EVM wallet, one `approve`, keeper `transferFrom` while you are away, into **that user's** Velocity account. Revoke with `approve(0)`. The keeper can never withdraw from Velocity. The shared testnet reserve is a labelled demo/testnet fallback. Mainnet allowance is not built and never spent. |
| Source chains | Wallet funding is live on Ethereum, Base and Arbitrum Sepolia. This deployment has also settled reserve-paid test USDC from NEAR, Base, Arbitrum and Ethereum (receipts below). `GET /api/chains` and `GET /api/evm/source` list chains, the spender, and remaining allowance. |
| WebSocket | Not used (see above) |

Paper trading is explicitly allowed by the hackathon FAQ ("Mainnet or devnet? Either. Paper trading is fine as well.").

## Verified on testnet

A live replay of FARTCOIN on 10 Oct 2025, on the production app, 1 Dec 2026: unguarded liquidated at $0.4448; guarded survived after four real top-ups totalling 56.43 dUSDT. Full receipts are in `POST /api/demo/run` and are re-checked on chain by `GET /api/verify`.


Multi-chain source proofs, also 1 Dec 2026 (~18:45 Africa/Accra, UTC), same demo Velocity account. Each hop has a receipt; `GET /api/verify` re-reads them, including the origin EVM transfer.

- **Base Sepolia** 3 USDC → 2.9952 dUSDT: [USDC transfer](https://sepolia.basescan.org/tx/0x3969e55cb0855af79fe97b31349774c4bb4ba679e7035585a52aa7758e718a2b) · [Tidepool](https://www.usetidepool.tech/v0/status?depositAddress=0x1c04bE4eF4FB17d5287Fe6Ed80048E1787acd1b6) · [Velocity deposit](https://explorer.solana.com/tx/5QdvDrtZS4VpScabPneSfFt6zP7CvhNfM4K96ZwH8KQ1FbsGdytKYZphPHmHj2HnB9bdNPaXuxtUUvMP91qVsCgJ?cluster=devnet)
- **Ethereum Sepolia** 3 USDC → 2.9952 dUSDT: [USDC transfer](https://sepolia.etherscan.io/tx/0xe797ef3d63027f6b5f3d6c8b194a16610c448859bc7b5069f23fc3262cde5450) · [Tidepool](https://www.usetidepool.tech/v0/status?depositAddress=0x9008Ba5a11dFcD653597895175B909326ed9755d) · [Velocity deposit](https://explorer.solana.com/tx/46kduEaECHDjmJUkVJDhUEEZYYBmviZEuf723QhbV9T46TFnrufppUwpjynZP4uVdHESmpTgXGexsEJ7tgbHwGTK?cluster=devnet)
- **Arbitrum Sepolia** 0.80 USDC → 0.7987 dUSDT: [USDC transfer](https://sepolia.arbiscan.io/tx/0x1afd83d38ab29ee095228421c25bae2cd0fd06812a0276fa820265b66de43157) · [Tidepool](https://www.usetidepool.tech/v0/status?depositAddress=0x12c1fFEA26AEde3799183b9D9d1b5a1A1b7f6B41) · [Velocity deposit](https://explorer.solana.com/tx/37L3Kr15WgKgXPBnFC9yETUeLypcADkZmVLMd2Hti8ooPeZfgsVSiQjFpKwaodHpSVepMid5xTsm14CghA3McnVf?cluster=devnet)

Flash Trade devnet, 1 Dec 2026 (~22:45 Africa/Accra, UTC): the keeper funded the demo wallet's Flash deposit ledger with 5 USDC via `deposit_direct`, and the owner didn't sign: [4bGf2t…](https://explorer.solana.com/tx/4bGf2tBrXoCV91dHsh2gY3mFEewLkEeEVsZ2qBW3obuH56Pu1JDBTVd6cY1qyZjYRwjD95mNhcRmxybZQXsahT4Y?cluster=devnet).

Velocity deposits from the FARTCOIN replay:

- [3SQhaRx…](https://explorer.solana.com/tx/3SQhaRxSCdHHbK6qfcb3hckAtHehYxsCVDMYZApB89aJYH1wach79fo8gRYcpoEDaEPikYpHRybSf8a313phHF1u?cluster=devnet)
- [3jUDpmq…](https://explorer.solana.com/tx/3jUDpmqUB7BfhXFBb2QJASUNE9Rhdj4tBrF3BD9UVcTYgLxMFNi6suLmWx3v5hYyTLFCHgp6XD9mQBJhhVLXoC3W?cluster=devnet)
- [5pA9Z88…](https://explorer.solana.com/tx/5pA9Z88ZeYKUeXZLKG7U4ZBe32pUTYaNMRkHy6pEa3V21xPe3MrYYquJZ4h3hyqrv4Jv8bx85TdgjLXKwDdTdaH3?cluster=devnet)
- [4VAYHvH…](https://explorer.solana.com/tx/4VAYHvHkioYb8j2foGDWidJbaNFqMTwC4WUSasnED5tc5z8EPBmrSAYpfRCTmH182pJv6zWhur3atJGejRSyi4cj?cluster=devnet)

## API for agents

No key needed to read. Set `H=http://localhost:3000` (or `H=<your-deploy-url>`).

```bash
curl -s $H/api/health
curl -s $H/api/coingecko                  # endpoints, cache, live numbers
curl -s $H/api/coingecko/signals?market=FARTCOIN
curl -s "$H/api/coingecko/ohlc?market=SOL&days=max"
curl -s $H/api/coingecko/trades?market=FARTCOIN
curl -s $H/api/risk/FARTCOIN              # live decision on a standard 5× long
curl -s -X POST $H/api/demo/run           # narrated crash + real tx links (does not move funds)
curl -s $H/api/verify                     # re-reads those txs on chain
curl -s $H/api/flash/36NRe6kU6S6rZe3V8utmXHWMu9ajae32kBWhTXNZVNZS   # Flash devnet: positions, margin, deposit ledger
```

`KEDGE_URL=$H node scripts/agent-check.mjs` runs all of the above. A throwaway wallet through faucet → setup → guard → position is `node scripts/agent-demo.mjs`. Full reference: [llms.txt](public/llms.txt) and [AGENTS.md](AGENTS.md).

## Run it yourself

```bash
cp .env.example .env.local   # COINGECKO_API_KEY, keeper/demo keys, NEAR and EVM reserve keys
npm install
npm test && npm run typecheck
npm run dev                  # http://localhost:3000
```

Needs Node 24 (`node:sqlite`). The reserves need Tidepool test USDC (NEAR and EVM); the keeper needs devnet SOL. Never commit keys.

<p align="center"><img src="docs/shots/docs.png" alt="In-app Docs: what's real, what's paper, and how a top-up walks from a Tidepool-supported chain to Velocity" width="760"></p>

## Attribution

Data provided by [CoinGecko](https://www.coingecko.com/en/api?utm_source=kedge&utm_medium=referral) ([brand guidelines](https://brand.coingecko.com/resources/attribution-guide)). Official combination mark is in `public/brand/`, from the [CoinGecko Brand Kit](https://brand.coingecko.com/resources/brand-kit).

Cross-chain top-ups are built for NEAR Intents and, on testnet, run on [Tidepool](https://www.usetidepool.tech). Perps: trading and top-ups on [Velocity](https://docs.velocity.exchange) (Solana perp DEX, forked from Drift) devnet; [Phoenix](https://docs.phoenix.trade) is watched read-only. Marks for Velocity and Phoenix come from their official sites (see `public/brand/SOURCE.txt`). Not financial advice.
