# Kedge

## Contents

1. [What Kedge is](#1-what-kedge-is)
2. [How the guard works](#2-how-the-guard-works)
3. [Live testnet on Velocity](#3-live-testnet-on-velocity)
4. [Phoenix on mainnet](#4-phoenix-on-mainnet)
5. [Confidential mode](#5-confidential-mode)
6. [Revoke and safety limits](#6-revoke-and-safety-limits)
7. [API and try it as an agent](#7-api-and-try-it-as-an-agent)
8. [Architecture and tech stack](#8-architecture-and-tech-stack)
9. [Hackathon](#9-hackathon)

## 1. What Kedge is

<p align="center"><img src="docs/shots/landing-top-light.png" alt="Kedge landing (light): long-tail perps liquidate in minutes, Kedge gets margin there first. A liquidation guard for Velocity and Phoenix." width="760"></p>

Long-tail perps (memecoins, new listings) can fall 20% in an hour, and their pools are thin. At 5× leverage that's the whole margin, so a position can go from healthy to **liquidated** before the trader sees it, and their spare USDC is often on another chain.

**Kedge is a liquidation guard** for [Velocity](https://docs.velocity.exchange) and [Phoenix](https://docs.phoenix.trade), two Solana perp exchanges. It watches the position with CoinGecko data and, when health or the odds of liquidation cross the line the trader set, adds margin automatically. Every top-up is capped, logged, and reversible.

| Venue | What Kedge does there |
| --- | --- |
| **[Velocity](https://docs.velocity.exchange)** | **Live testnet guard** on Solana devnet: real keeper top-ups into your Velocity account. See [section 3](#3-live-testnet-on-velocity). |
| **[Phoenix](https://docs.phoenix.trade)** | **Live mainnet watch** of trader margin, markets and funding, plus a **zero-spend dry run**. See [section 4](#4-phoenix-on-mainnet). |

- **30 seconds:** after `npm run dev`, open the app (you're on the public demo account) → Replay a crash → watch the 10 Oct 2025 FARTCOIN long get liquidated without the guard and survive with it, with four real testnet receipts.
- **For agents:** [llms.txt](public/llms.txt) · [AGENTS.md](AGENTS.md) · `KEDGE_URL=http://localhost:3000 node scripts/agent-check.mjs`

Data provided by [CoinGecko](https://www.coingecko.com/en/api?utm_source=kedge&utm_medium=referral).

<p><img src="public/brand/coingecko-lockup-light.svg" alt="CoinGecko" height="22"></p>

<p align="center"><img src="docs/shots/app.png" alt="Kedge overview on the demo account: a guarded FARTCOIN long, live CoinGecko price, health, liquidation odds, and the markets table" width="760"></p>

## 2. How the guard works

Four parts, in the order a trader meets them: delegate access, a capped allowance, the keeper's top-up, and the decision log.

### 2.1 Delegate access

[Velocity](https://docs.velocity.exchange) (a Solana perp DEX, forked from Drift) lets an account owner name one **delegate**. Kedge's keeper is that delegate, and Velocity's program decides what a delegate may do, not Kedge:

| The keeper can | The keeper can't |
| --- | --- |
| Deposit collateral into your Velocity account (that's the top-up) | Withdraw anything: the program checks the signer is the account authority and refuses a delegate ([proof](https://explorer.solana.com/tx/2hfTH9rgLAykRTVpcCdq7LEHkMaQ8RFsGg1y6oDBeTcVsrrmyLyk7kfRmvVsC68MZMSnHhgb2sMEVqKBgp3ENYvN?cluster=devnet)) |
| Read your account (anyone can) | Change your delegate or close your account: both need your signature |

The keeper only ever uses its delegate access to deposit. A real delegate deposit: [5ANhiWMR…](https://explorer.solana.com/tx/5ANhiWMRPNUjHKa8BZvztyz8LPyoQFUggrizR39Qricr7FTjhK2JSmYJXQtxjNkdJXCDkbPXyFj8shUCit447ZKp?cluster=devnet).

### 2.2 A capped and revocable allowance

**Your funds, your wallet, one capped signature.** Before the keeper can pull anything, you approve a cap once in your own wallet:

- **Your EVM wallet** (any injected wallet: MetaMask, Rabby, Coinbase Wallet, Brave and others) on Ethereum, Base or Arbitrum Sepolia: one ERC-20 `approve` for the cap you choose. While you are away the keeper may only `transferFrom` up to that cap and your daily limit. Revoke with `approve(0)`.
- **Your Solana wallet:** one SPL Token `Approve` makes the keeper a capped delegate of your dUSDT account. Revoke with an SPL `Revoke`.

The remaining allowance is read on chain (`GET /api/evm/source`, `GET /api/tx/allowance?wallet=`). Details of each funding route are in [section 3](#3-live-testnet-on-velocity); every revoke path is in [section 6](#6-revoke-and-safety-limits).

### 2.3 The keeper top-up near liquidation

One keeper serves every user. Every 15 seconds it reads CoinGecko once per market (shared cache) and walks each open position. Guard settings, caps, daily budget and the decision log are **per wallet**, and a top-up only ever lands in **that user's** Velocity account.

For each position the engine (`src/lib/risk/engine.ts`) computes:

```
equity = margin + size × (price − entry)
maintenance = size × price × MMR
health = 100 × (1 − maintenance / equity)
odds = 2 × Φ(−|ln(liq / price)| / (σ_eff × √horizon))
```

MMR comes from the venue: Velocity's on-chain perp market account for SOL, BTC and ETH, and Phoenix's live market spec for long-tail markets. σ is scaled up for thin or fast-moving Orca / Meteora / Raydium pools, for a burst of sells on the lead pool, and when DEX pool prices disagree with CoinGecko's aggregate.

| Decision | When | What happens |
| --- | --- | --- |
| **Hold** | Health above your warn line and odds under your limit | Logged. Nothing spent. |
| **Warn** | Health under the warn line (default 50) | Logged. Nothing spent. |
| **Top up** | Health under the trigger (default 30), or odds over the limit (default 15% within 60 min) | The keeper adds margin sized to the larger of what brings health back to your target (default 55) and what halves the odds, within your per-top-up and daily caps. |
| **Blocked** | A top-up was due but a safety rule said no | Nothing spent. The reason is logged (see 2.4). |

### 2.4 The decision log, including blocked reasons

The log records each decision when the action changes (and every 30 minutes as a heartbeat), with every input: the price used, CoinGecko price, σ, liquidity grade and multiplier, funding, MMR and its source, margin, size, entry and on-chain collateral. With those you can recompute health and odds by hand. Each top-up stores its steps with explorer links.

When a top-up is **blocked**, the entry carries a plain-language badge and a **Why it was blocked** line:

| Badge | Meaning |
| --- | --- |
| Blocked: guard paused | The guard is paused, so no top-up was sent. |
| Blocked: already in progress | A top-up is already on its way. |
| Blocked: cooldown | The last top-up was less than your cooldown ago (default 3 min). |
| Blocked: daily limit used | Your daily cap is used up in the rolling 24 h. The entry says when it frees up. |
| Blocked: not enough funds | The funding source holds less than the top-up needs. |
| Blocked: no deposit permission | Kedge isn't this account's delegate, so it can't deposit. |
| Blocked: no trading account | This wallet has no Velocity account yet. |

Public and read-only for any wallet: `GET /api/log/{wallet}`.

| Decision log (light) | Decision log (dark) |
| --- | --- |
| [![Decision log, light](docs/shots/log-light.png)](docs/shots/log-light.png) | [![Decision log, dark](docs/shots/log-dark.png)](docs/shots/log-dark.png) |

## 3. Live testnet on Velocity

On **Velocity** you can run the full guard today on Solana devnet, with **real keeper top-ups**: real testnet transactions on every hop, deposited into your Velocity account on chain.

### 3.1 Set up

Connecting a wallet does not by itself create a perp account. **Set up guard** does, typically in one v0 transaction: create the associated token account, mint faucet dUSDT, init the Velocity account, deposit, and set Kedge's keeper as **delegate**. The walkthrough (help button in the top bar) explains the path first and is skippable.

- **New wallet:** setup creates a Velocity devnet account **owned by your wallet**.
- **Existing Velocity account:** setup skips creation and only asks you to add the deposit-only delegate (if it isn't already Kedge) and save your guard limits. Your existing collateral stays yours.

<p align="center"><img src="docs/shots/walkthrough.png" alt="First-time walkthrough after connecting a wallet: a Velocity account is owned by you, and Set up guard creates it unless one already exists" width="760"></p>

### 3.2 Funding: your EVM wallet via Tidepool, or your Solana wallet

Pick a funding source in the Guard funding step (setup wizard or Guard settings):

| Funding source | How it works |
| --- | --- |
| **Your EVM wallet** | One capped ERC-20 `approve` on Ethereum, Base or Arbitrum Sepolia. On a top-up the keeper `transferFrom`s test USDC up to your cap, [Tidepool](https://www.usetidepool.tech) (the testnet of NEAR Intents) routes it to dUSDT on Solana devnet, and the keeper deposits it into your Velocity account as delegate. About 45–60 s end to end. |
| **Your Solana wallet** | One SPL Token `Approve` of a capped dUSDT allowance to the keeper (mint `GqmEqYsy8EyvofDpmtFxK8zhYrgWgNokAtYoduQdL7v6`). On a top-up the keeper moves dUSDT from your token account straight into your Velocity account in **one transaction**, with no bridge. |
| **Shared testnet reserve** | A labelled demo/testnet fallback, used by the public demo account. For EVM funding you can leave the fallback on, so a top-up still goes through if your allowance or balance is too low; the log labels it. |

The EVM route, hop by hop:

1. **Quote:** Kedge asks Tidepool for an exact-input quote: test USDC on the source chain you picked → Velocity dUSDT on Solana devnet, paid to the keeper.
2. **Pay:** the keeper `transferFrom`s your wallet into the quote's deposit address, only up to your cap and daily limit (or the labelled reserve fallback pays).
3. **Settle:** Tidepool's solver fills the intent on NEAR and pays dUSDT on Solana devnet.
4. **Deposit:** the keeper deposits exactly what arrived into your Velocity account, as delegate.

Top-ups run one at a time through a single queue, so nonces and balances never race. Optional [Confidential mode](#5-confidential-mode) hides which EVM wallet funded a top-up.

### 3.3 Verified on testnet

A live replay of FARTCOIN on 10 Oct 2025, on the production app, 1 Dec 2026: unguarded liquidated at $0.4448; guarded survived after four real top-ups totalling 56.43 dUSDT. Full receipts are in `POST /api/demo/run` and are re-checked on chain by `GET /api/verify`.

Velocity deposits from the FARTCOIN replay:

- [3SQhaRx…](https://explorer.solana.com/tx/3SQhaRxSCdHHbK6qfcb3hckAtHehYxsCVDMYZApB89aJYH1wach79fo8gRYcpoEDaEPikYpHRybSf8a313phHF1u?cluster=devnet)
- [3jUDpmq…](https://explorer.solana.com/tx/3jUDpmqUB7BfhXFBb2QJASUNE9Rhdj4tBrF3BD9UVcTYgLxMFNi6suLmWx3v5hYyTLFCHgp6XD9mQBJhhVLXoC3W?cluster=devnet)
- [5pA9Z88…](https://explorer.solana.com/tx/5pA9Z88ZeYKUeXZLKG7U4ZBe32pUTYaNMRkHy6pEa3V21xPe3MrYYquJZ4h3hyqrv4Jv8bx85TdgjLXKwDdTdaH3?cluster=devnet)
- [4VAYHvH…](https://explorer.solana.com/tx/4VAYHvHkioYb8j2foGDWidJbaNFqMTwC4WUSasnED5tc5z8EPBmrSAYpfRCTmH182pJv6zWhur3atJGejRSyi4cj?cluster=devnet)

Multi-chain source proofs, also 1 Dec 2026 (~18:45 Africa/Accra, UTC), same demo Velocity account. Each hop has a receipt; `GET /api/verify` re-reads them, including the origin EVM transfer.

- **Base Sepolia** 3 USDC → 2.9952 dUSDT: [USDC transfer](https://sepolia.basescan.org/tx/0x3969e55cb0855af79fe97b31349774c4bb4ba679e7035585a52aa7758e718a2b) · [Tidepool](https://www.usetidepool.tech/v0/status?depositAddress=0x1c04bE4eF4FB17d5287Fe6Ed80048E1787acd1b6) · [Velocity deposit](https://explorer.solana.com/tx/5QdvDrtZS4VpScabPneSfFt6zP7CvhNfM4K96ZwH8KQ1FbsGdytKYZphPHmHj2HnB9bdNPaXuxtUUvMP91qVsCgJ?cluster=devnet)
- **Ethereum Sepolia** 3 USDC → 2.9952 dUSDT: [USDC transfer](https://sepolia.etherscan.io/tx/0xe797ef3d63027f6b5f3d6c8b194a16610c448859bc7b5069f23fc3262cde5450) · [Tidepool](https://www.usetidepool.tech/v0/status?depositAddress=0x9008Ba5a11dFcD653597895175B909326ed9755d) · [Velocity deposit](https://explorer.solana.com/tx/46kduEaECHDjmJUkVJDhUEEZYYBmviZEuf723QhbV9T46TFnrufppUwpjynZP4uVdHESmpTgXGexsEJ7tgbHwGTK?cluster=devnet)
- **Arbitrum Sepolia** 0.80 USDC → 0.7987 dUSDT: [USDC transfer](https://sepolia.arbiscan.io/tx/0x1afd83d38ab29ee095228421c25bae2cd0fd06812a0276fa820265b66de43157) · [Tidepool](https://www.usetidepool.tech/v0/status?depositAddress=0x12c1fFEA26AEde3799183b9D9d1b5a1A1b7f6B41) · [Velocity deposit](https://explorer.solana.com/tx/37L3Kr15WgKgXPBnFC9yETUeLypcADkZmVLMd2Hti8ooPeZfgsVSiQjFpKwaodHpSVepMid5xTsm14CghA3McnVf?cluster=devnet)

### 3.4 What's real on Velocity

| Piece | Status |
| --- | --- |
| CoinGecko data | Real, live Pro API |
| Velocity account, collateral, delegate | Real, Solana devnet |
| Top-ups (EVM wallet via Tidepool, Solana wallet allowance, labelled reserve) | Real testnet transactions |
| Positions | **Paper**: opened at the live CoinGecko price, margined by real Velocity collateral. Velocity devnet refuses fills because its oracle is ~46 days stale ([proof](https://explorer.solana.com/tx/2FBaC8sjxqMZrp6Kzz3KpE2fVGuT1ysKiePomGJkTTh2Tb48Zrcvpz65Nz8PoqozhWxhfG81ZKqELrEz6sPQMniN?cluster=devnet)) |
| Shadow price | Simulated on request, labelled wherever it's on |
| Crash replay | Historical CoinGecko candles; top-ups real or simulated, labelled |
| Backtest | Historical closes, bridging modelled as a one-bar delay |

## 4. Phoenix on mainnet

On **Phoenix**, a Solana perp DEX by Ellipsis Labs, Kedge works with live mainnet data:

- **Phoenix watch** (`/app/phoenix`): live mainnet trader margin, markets and funding, priced by CoinGecko. It prefills your connected wallet, and you can paste any authority. Read-only: nothing is signed or moved. API: `GET /api/phoenix/{authority}`.
- **Mainnet dry run** (`/app/mainnet`): the Testnet / Mainnet switch in the top bar (persisted as `kedge:network`). It reads live **Phoenix and Velocity mainnet** positions, runs the same CoinGecko `decide()` engine, and fetches real [NEAR Intents 1Click](https://docs.near-intents.org/api-reference/oneclick/request-a-swap-quote) quotes with `dry: true` (amount, fee, ETA, route). It is zero-spend: `signed: false`, `spent: false`, and Kedge never signs or sends a mainnet transaction. API: `GET /api/mainnet/simulate?trader={wallet}`.

Velocity and Phoenix sit side by side in the app: Velocity is the live testnet guard with real top-ups; Phoenix is the live mainnet watch and dry run.

<p align="center"><img src="docs/shots/mainnet.png" alt="Mainnet dry run in the app: the top bar is on Mainnet, the dry-run banner is visible, and nothing is signed, sent, or spent" width="760"></p>

## 5. Confidential mode

Turn on **Confidential mode** in the Guard funding step (setup wizard or Guard settings), next to the EVM source-chain picker. It is off by default, so top-ups are public unless you choose otherwise. Kedge then asks Tidepool for each quote with `confidentiality: "basic"`, and the swap settles as a Confidential Intents swap.

- **What it hides:** which wallet funded the top-up. Your deposit goes into Tidepool's treasury and the payout to Solana is a separate transaction, so no public transaction links your EVM wallet to your Solana account, and Tidepool's public status hides the parties, amounts and swap transactions. Kedge's public receipts for a confidential top-up also leave out your EVM address and the origin-chain transaction.
- **What stays visible:** the amount deposited into your perps margin. The Velocity deposit is an ordinary on-chain transaction. Tidepool and Kedge's keeper still know the route while it settles, and on a quiet testnet an observer could guess a pair from timing and similar amounts.
- **Speed:** confidential top-ups take longer, usually one to two minutes more, because Tidepool seals the route in a TEE before paying out.
- **View key:** each confidential quote returns a `viewKey`. Kedge stores it server-side only (`topup_keys` table) to check the swap's full status; it never appears in an API response, receipt or log.
- **Log:** confidential receipts carry a **Confidential** badge in the decision log.

## 6. Revoke and safety limits

You can stop Kedge at any time, in layers:

| Control | Where | Effect |
| --- | --- | --- |
| **Pause the guard** | Guard → Guard on/off switch | The keeper still checks and logs, but never tops up. |
| **Revoke the delegate** | Guard → Access → Revoke | One transaction sets your Velocity delegate back to none. From the next block the program rejects any deposit Kedge sends. Your positions and collateral don't change. |
| **Revoke the EVM allowance** | Guard → funding → **Revoke (approve 0)** | `approve(0)`: the keeper can no longer pull from your EVM wallet. |
| **Revoke the Solana allowance** | Guard → Access → Revoke (added as a step when your funding source is your Solana wallet) | SPL `Revoke`: the keeper can no longer move your dUSDT. |

Safety limits the keeper checks before every top-up:

| Limit | Default | Range you can set |
| --- | --- | --- |
| Per-top-up limit (`maxTopUp`) | 25 dUSDT | 1–50 |
| Daily cap (`dailyCap`, rolling 24 h) | 100 dUSDT | 1–200 |
| Cooldown between top-ups | 3 min | 1 min–24 h |
| EVM allowance cap | 50 USDC | 1–1,000 |
| Solana allowance cap | 50 dUSDT | 1–1,000 |

Plus: one top-up in flight at a time, a funds check against the funding source, and the deposit-only delegate. Anything a rule stops is logged as blocked with its reason ([section 2.4](#24-the-decision-log-including-blocked-reasons)).

## 7. API and try it as an agent

No key needed to read. Set `H=http://localhost:3000` (or `H=<your-deploy-url>`).

### 7.1 Read endpoints

| Endpoint | Returns |
| --- | --- |
| `GET /api/health` | Service and keeper status, CoinGecko status |
| `GET /api/status` | Keeper, reserves per source chain, Velocity oracle age, recent top-ups, demo wallet |
| `GET /api/chains` | Tidepool source chains, which are live, balances, `evmSpender` |
| `GET /api/coingecko` | Every CoinGecko endpoint in use, what it drives, cache stats, live numbers per market |
| `GET /api/coingecko/signals?market=FARTCOIN` · `GET /api/markets` | Per-market signals |
| `GET /api/coingecko/ohlc?market=SOL&days=max` · `GET /api/coingecko/trades?market=FARTCOIN` | OHLC history, pool trades |
| `GET /api/risk/{market}` | `decide()` on a standard paper long (5×, 100 dUSDT, default guard) at the live CoinGecko price |
| `GET /api/account/{wallet}` | Collateral, delegate, positions, live decision |
| `GET /api/log/{wallet}?limit=50` | Decisions with inputs and blocked reasons; top-ups with receipts |
| `GET /api/phoenix/{authority}` | Read-only Phoenix mainnet trader margin, priced by CoinGecko |
| `GET /api/mainnet/simulate?trader={wallet}` | Mainnet dry run, `dry: true`, never sends a transaction |
| `GET /api/backtest?market=FARTCOIN&side=long&leverage=5&days=60` | Backtest, guarded vs unguarded |
| `GET /api/candles?market=FARTCOIN&range=24h\|30d\|1y\|max` | Chart candles |
| `GET /api/replay` | Crash scenarios and any running replay |
| `GET /api/evm/source?chain=base-sepolia&owner=0x…` | USDC balance, remaining allowance, spender. Never spends. |
| `GET /api/tx/allowance?wallet=` | Remaining Solana dUSDT allowance |
| `GET /api/verify` | Re-reads the verified transactions on chain |

### 7.2 Write endpoints

| Endpoint | Does |
| --- | --- |
| `POST /api/faucet {wallet, sol:true}` | 1,000 dUSDT + up to 0.05 devnet SOL, once per wallet per 12 h |
| `POST /api/tx/setup {wallet, deposit}` · `POST /api/tx/delegate {wallet, revoke?}` · `POST /api/tx/deposit {wallet, amount}` | Unsigned v0 transactions (base64) |
| `POST /api/tx/allowance {wallet, cap}` or `{wallet, revoke: true}` | Unsigned Solana allowance approve / revoke |
| `POST /api/tx/send {wallet, kind, tx}` | Relay a wallet-signed transaction |
| `POST /api/guard {message, signature}` | Save guard settings (signed message, action `save-guard`) |
| `POST /api/positions {message, signature}` | Open or close a paper position |
| `POST /api/demo/run` (also GET) | Narrated 10 Oct 2025 FARTCOIN crash with the four real testnet top-ups from the live replay. Demo output: it moves no funds (`executedLive: false`). |
| `POST /api/replay {scenario, real}` | Start a crash replay |

Signed message format (ed25519 over the UTF-8 text, signature base58; nonce 16–64 hex chars, single use; issued within 5 minutes):

```
Kedge (Solana devnet) asks you to sign this to save your guard settings.
It moves no funds and costs nothing.

Action: save-guard
Wallet: <base58 pubkey>
Payload: <compact JSON>
Nonce: <hex>
Issued: <ISO time>
```

### 7.3 Try it as an agent

```bash
H=${KEDGE_URL:-http://localhost:3000}

# 1. Confirm the service and CoinGecko are live
curl -s $H/api/health | jq '{ok, keeper: .keeper.cycles, coingecko: .coingecko}'
curl -s $H/api/chains | jq '{live, chains: [.chains[] | {id, live, usdc}]}'

# 2. Read signals and a risk decision
curl -s $H/api/coingecko/signals?market=FARTCOIN | jq '.signals | {price, vol1hPct, liquidity, tradeFlow, fundingRatePct}'
curl -s $H/api/risk/FARTCOIN | jq '{action: .decision.action, health: .decision.assessment.health, odds: .decision.assessment.liqProbability, reasons: .decision.reasons}'

# 3. The narrated crash demo, then verify the receipts on chain
curl -s -X POST $H/api/demo/run | jq '{title, executedLive, outcome}'
curl -s $H/api/verify | jq '{ok, checked, passed, failed}'

# 4. Watch the public demo account and its decision log
DEMO=$(curl -s $H/api/status | jq -r .demoWallet)
curl -s $H/api/account/$DEMO | jq '.positions[] | select(.closed_at == null) | {market, side, action: .live.decision.action}'
curl -s "$H/api/log/$DEMO?limit=8" | jq '.events[] | {at, title}'

# 5. Phoenix on mainnet: the zero-spend dry run
curl -s "$H/api/mainnet/simulate?trader=H6vnSMKRdy3rzE4ogpCnyd685ovxXUNfdRyxG93gJA4Z" | jq '{dryRun, signed, spent, decisions: [.decisions[] | {venue, market, action, amount}]}'
```

- **One-shot check of every agent endpoint:** `KEDGE_URL=$H node scripts/agent-check.mjs`
- **Guard a throwaway wallet end to end** (faucet → one-tx setup → signed guard → signed paper long → read account and log): `KEDGE_URL=$H node scripts/agent-demo.mjs`

Full agent guide: [AGENTS.md](AGENTS.md) and [llms.txt](public/llms.txt) (served at `/llms.txt`).

### 7.4 Run it yourself

```bash
cp .env.example .env.local   # COINGECKO_API_KEY, keeper/demo keys, NEAR and EVM reserve keys
npm install
npm test && npm run typecheck
npm run dev                  # http://localhost:3000
```

Needs Node 24 (`node:sqlite`). The reserves need Tidepool test USDC (NEAR and EVM); the keeper needs devnet SOL. Never commit keys.

## 8. Architecture and tech stack

```mermaid
flowchart LR
  CG[CoinGecko Pro API] -->|price, σ, pools, trades, funding, OHLC| API[Kedge server]
  API -->|every 15s decide| K[Keeper]
  SRC[Your EVM wallet, one capped approve] -->|keeper transferFrom| TP[Tidepool / NEAR Intents testnet]
  K -->|quote, wait| TP
  TP -->|dUSDT on Solana devnet| K
  SOL[Your Solana wallet, capped SPL allowance] -->|one tx: pull + deposit| V
  K -->|deposit as delegate| V[Velocity devnet]
  PHX[Phoenix mainnet, public API] -.->|read-only watch, dry run| API
  W[Wallet] -->|signs setup / revoke| API
```

- **Next.js 16** App Router, **React 19**, **TypeScript**, **Tailwind 4**, Phosphor icons. Deployed on Railway.
- **Solana:** `@solana/web3.js`, `@solana/spl-token`, Wallet Standard, `@velocity-exchange/sdk` (Velocity, a Drift v2 fork; program `vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P`). The server builds unsigned transactions and relays signed ones; the browser never has an RPC URL.
- **EVM wallets:** wagmi + viem for the capped ERC-20 approve.
- **Bridging:** Tidepool (testnet of NEAR Intents) for EVM top-ups; NEAR Intents 1Click dry quotes for the mainnet dry run.
- **Data:** CoinGecko Pro API, server-side cache shared by the keeper and every page.
- **Storage:** SQLite via `node:sqlite` (Node 24). The keeper starts from `src/instrumentation.ts`.

### 8.1 How CoinGecko API is used

All calls go through `src/server/coingecko.ts`: Pro base `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`. The browser never holds the key. Live inventory: `GET /api/coingecko` and `/app/data`.

| Endpoint | Used for |
| --- | --- |
| `/simple/price` | Live price → equity, health, distance to liquidation (cached 10 s, keeper every 15 s) |
| `/coins/{id}/market_chart?days=1` | 5-minute closes → σ per √minute, blended with the last 30 minutes |
| `/coins/{id}/market_chart/range` | Backtests. Hourly for 2–90 days, daily above 90 days (as far as CoinGecko keeps it: BTC daily OHLC from 2013, SOL from 2020) |
| `/coins/{id}/ohlc` and `/ohlc/range` | 30-day / 1-year / max charts (OHLC) |
| `/onchain/networks/solana/tokens/{mint}/pools` | Orca / Meteora / Raydium depth → grade A–D → σ multiplier; each pool's price vs CoinGecko's aggregate, and cross-pool divergence |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | 5-minute DEX candles for the 24h chart and crash replays |
| `/onchain/networks/solana/pools/{pool}/trades` | 15-minute net buy/sell on the lead pool; a net sell ≥ 3% of reserve bumps σ |
| `/derivatives/exchanges/phoenix` | Funding rate and open interest per market |

<p align="center"><img src="docs/shots/landing-reads-market.png" alt="How Kedge reads the market: five CoinGecko signals as cards feeding decide(), plus individual DEX pool prices versus the aggregate" width="760"></p>

<p align="center"><img src="docs/shots/data.png" alt="CoinGecko data page: which endpoint feeds which decision, with live numbers from this cycle and monospace endpoint paths" width="760"></p>

### 8.2 Code structure

```
kedge/
├── src/app/                  # Next.js App Router: landing, /app pages, API routes
│   ├── page.tsx              # Landing
│   ├── app/                  # Overview, Positions, Guard, Log, Replay, Backtest, Phoenix watch, Mainnet dry run, CoinGecko data, Docs, Faucet
│   └── api/                  # JSON API (the only thing the browser talks to)
├── src/components/           # UI: shell, walkthrough, setup/open modals, charts, CoinGecko/venue marks, funding source
├── src/lib/                  # Shared types, markets, chains catalog, risk engine (pure, tested), block reasons, verified txs
├── src/server/               # Keeper, CoinGecko client, Tidepool, 1Click dry quotes, NEAR/EVM payers, Velocity, Phoenix, Solana txs, SQLite
├── programs/kedge-phoenix-guard/  # Solana program (Rust, Pinocchio, phoenix-rise CPI) for a deposit-only Phoenix guard
├── public/brand/             # Official CoinGecko, Velocity and Phoenix marks (see SOURCE.txt)
├── public/llms.txt           # Agent-oriented description + curl examples
├── scripts/                  # agent-check.mjs, agent-demo.mjs
├── docs/shots/               # README screenshots
├── AGENTS.md                 # Agent guide
└── .env.example
```

## 9. Hackathon

Built for **Superteam × CoinGecko "Long Tail" — Trading & Financial Markets with CoinGecko Data** (1–15 Dec 2026), **Trading track**.

The track asks for tools that help traders **manage positions** on Solana, with **the numbers right and the risk visible**. Kedge is a risk dashboard plus an execution path: CoinGecko data decides when and how much to add; Solana holds the account, the delegate constraint, and the deposit.

| Criterion (from the listing) | How Kedge meets it |
| --- | --- |
| **Usefulness** — a real problem for a specific user, something they'd use next week | A perp trader on a long-tail market who cannot sit on the book. Caps, a revoke button, and a deposit-only delegate are the product, not a dashboard of prices. |
| **CoinGecko data at work** — the data drives the product, and it's used well | Price, 5-minute σ, pool depth, pool trades and Phoenix funding all go into `decide()`. Charts and backtests use onchain OHLCV and `/ohlc` / `market_chart/range`. Live map: `/app/data`. |
| **Execution** — works end to end, a judge can run it from the README | This README, `.env.example`, `npm test` (13 tests on the pure engine), `node scripts/agent-check.mjs` and `scripts/agent-demo.mjs`. |
| **Solana integration** — onchain data, wallets, programs | Wallet Standard connect; server-built v0 transactions; Velocity devnet account, faucet, delegate and deposit; Phoenix mainnet reads; browser never talks to an RPC. |
| **Design and demo** — clear UX and a clear 3-minute story | Landing, frosted sidebar, light/dark, the crash replay with receipts. The shortest path is Replay a crash. |
| **This track's lens: are the numbers right, and is the risk handled?** | Health, liq price and odds are derived in `src/lib/risk/engine.ts` (tested). Every log line stores the inputs so a number can be recomputed. Risk handled: caps, cooldown, funds check, deposit-only delegate, revoke, and honest labels for paper positions and shadow/replay. |

<p align="center"><img src="docs/shots/docs.png" alt="In-app Docs" width="760"></p>

**Attribution.** Data provided by [CoinGecko](https://www.coingecko.com/en/api?utm_source=kedge&utm_medium=referral) ([brand guidelines](https://brand.coingecko.com/resources/attribution-guide)). Official combination mark is in `public/brand/`, from the [CoinGecko Brand Kit](https://brand.coingecko.com/resources/brand-kit). Cross-chain top-ups are built for NEAR Intents and, on testnet, run on [Tidepool](https://www.usetidepool.tech). Perps: [Velocity](https://docs.velocity.exchange) (Solana devnet, real keeper top-ups) and [Phoenix](https://docs.phoenix.trade) (mainnet watch and zero-spend dry run). Marks for Velocity and Phoenix come from their official sites (see `public/brand/SOURCE.txt`). Not financial advice.
