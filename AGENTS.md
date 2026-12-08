# AGENTS.md

Two audiences: agents that want to **use** Kedge through its API, and agents that **work on** this repo. The same order as [README.md](README.md).

## 1. What Kedge is

Long-tail perps can fall 20% in an hour; at 5× leverage that's the whole margin, and liquidation can happen before the trader reacts. **Kedge is a liquidation guard** for [Velocity](https://docs.velocity.exchange) and [Phoenix](https://docs.phoenix.trade), two Solana perp exchanges. It watches a position with CoinGecko data and, when health or liquidation odds cross the trader's line, tops up margin from the trader's own wallet: **your funds, your wallet, one capped signature**.

- **Velocity:** live testnet guard on Solana devnet, with real keeper top-ups.
- **Phoenix:** live mainnet watch (trader margin, markets, funding) plus a zero-spend dry run.

## 2. How the guard works

- **Delegate access:** Kedge's keeper is the Velocity account's delegate. Velocity's program lets a delegate deposit but refuses a delegate's withdrawals. The keeper only ever deposits.
- **Capped and revocable allowance:** the user approves a cap once (ERC-20 `approve` from an EVM wallet, or SPL Token `Approve` from a Solana wallet). The keeper can only pull up to that cap and the daily limit. Revoke with `approve(0)` or SPL `Revoke`.
- **Keeper top-up near liquidation:** one keeper serves all users. Every 15 seconds it reads CoinGecko once per market and walks each open position through `decide()` in `src/lib/risk/engine.ts`. Actions: `hold`, `warn`, `top_up`, `blocked`. Guard settings, caps, daily budget and the decision log are per wallet; a top-up only ever deposits into that user's Velocity account.
- **Decision log:** each decision stores its CoinGecko inputs; each top-up stores its transactions. Blocked entries carry a plain-language reason (`src/lib/block-reason.ts`): guard paused, already in progress, cooldown, daily limit used (with when it frees up), not enough funds, no deposit permission, no trading account. Read it at `GET /api/log/{wallet}`.

## 3. Live testnet on Velocity

- Setup is one v0 transaction: ATA, faucet mint, init, deposit, set the keeper as deposit-only delegate. If the wallet already has a Velocity account, setup skips creation and only asks for the delegate and limits.
- **Your EVM wallet** (`fundingSource: "wallet"`): one capped ERC-20 `approve` from any injected EVM wallet on Ethereum, Base or Arbitrum Sepolia. On a top-up the keeper `transferFrom`s test USDC up to the cap, Tidepool (testnet of NEAR Intents) routes it to dUSDT on Solana devnet, and the keeper deposits it into that user's Velocity account. Remaining allowance: `GET /api/evm/source`.
- **Your Solana wallet** (`fundingSource: "solana"`, `solanaCap`): one SPL Token Approve of a capped dUSDT allowance (mint `GqmEqYsy8EyvofDpmtFxK8zhYrgWgNokAtYoduQdL7v6`) to the keeper. On a top-up the keeper pulls from the user's token account and deposits into that user's Velocity account in one transaction, no bridge. Unsigned approve/revoke tx: `POST /api/tx/allowance {wallet, cap}` or `{wallet, revoke: true}`; remaining: `GET /api/tx/allowance?wallet=`.
- **Shared testnet reserve** (`fundingSource: "reserve"`): a labelled demo/testnet fallback used by the public demo and `scripts/agent-demo.mjs`. With EVM funding, `fallbackToReserve` (default on) lets the reserve pay, labelled, if the allowance or balance is too low.
- Positions on Velocity devnet are paper (opened at the live CoinGecko price, margined by real Velocity collateral); deposits and top-ups are real.

## 4. Phoenix on mainnet

- **Phoenix watch** (`/app/phoenix`, `GET /api/phoenix/{authority}`): live mainnet trader margin, markets and funding, priced by CoinGecko. Read-only.
- **Mainnet dry run** (`/app/mainnet`, `GET /api/mainnet/simulate?trader={wallet}`): the in-app Testnet/Mainnet switch (`kedge:network` in localStorage). Live Phoenix and Velocity mainnet positions, the same CoinGecko `decide()` engine, and NEAR Intents 1Click quotes with `dry: true`. `signed: false`, `spent: false`. It must never broadcast a transaction.

## 5. Confidential mode

A guard's `confidential: true` (default false) makes the keeper's Tidepool quotes use `confidentiality: "basic"` (Confidential Intents). It hides the link between the funding EVM wallet and the Solana payout; the Velocity margin deposit amount stays public on chain. Confidential top-ups take about one to two minutes longer. The toggle sits next to the EVM source-chain picker. The quote's `viewKey` is stored server-side only (`topup_keys` table) and must never be returned by an API, logged or put in a receipt. Confidential receipts omit the EVM address and origin tx and carry `confidential: true`.

## 6. Revoke and safety limits

- Pause: guard `enabled: false`. The keeper checks and logs but never tops up.
- Revoke delegate: `POST /api/tx/delegate {wallet, revoke: true}` builds the unsigned tx; relay with `POST /api/tx/send`.
- Revoke EVM allowance: `approve(0)` in the EVM wallet (Guard → funding → Revoke).
- Revoke Solana allowance: SPL Revoke via `POST /api/tx/allowance {wallet, revoke: true}`.
- Limits (default, allowed range): per-top-up 25 (1–50), daily cap 100 (1–200, rolling 24 h), cooldown 3 min (1–1440), EVM allowance cap 50, Solana allowance cap 50 (1–1,000). The per-top-up limit can't exceed the daily cap.

## 7. API and try it as an agent

Base URL: `http://localhost:3000` (or `KEDGE_URL=<your-deploy-url>`). No API key for reads. Every page in the app is built from these endpoints.

### 7.1 Confirm the service and CoinGecko are live

```bash
H=${KEDGE_URL:-http://localhost:3000}
curl -s $H/api/health | jq '{ok, keeper: .keeper.cycles, coingecko: .coingecko}'
curl -s $H/api/chains | jq '{live, evmReserve, chains: [.chains[] | {id, live, usdc, note}]}'
curl -s $H/api/coingecko | jq '{attribution, originCalls, cacheHits, endpoints: [.endpoints[].path]}'
```

`GET /api/coingecko` lists every CoinGecko endpoint in use, what it drives, cache stats, and live numbers per market.

### 7.2 Read signals, history, trades and a risk decision

```bash
curl -s $H/api/coingecko/signals?market=FARTCOIN | jq '.signals | {price, vol1hPct, liquidity, tradeFlow, fundingRatePct}'
curl -s "$H/api/coingecko/ohlc?market=SOL&days=max" | jq '{days, n: (.candles|length), first: .candles[0].time, last: .candles[-1].close}'
curl -s $H/api/coingecko/trades?market=FARTCOIN | jq '{pool, flow}'
curl -s $H/api/risk/FARTCOIN | jq '{price: .signals.price, action: .decision.action, health: .decision.assessment.health, odds: .decision.assessment.liqProbability, reasons: .decision.reasons}'
```

### 7.3 The narrated demo, then verify the transactions on chain

```bash
curl -s -X POST $H/api/demo/run | jq '{title, executedLive, demoOutput, outcome, hops: [.topUps[].hops[].url]}'
curl -s $H/api/verify | jq '{ok, checked, passed, failed}'
```

`POST /api/demo/run` (also GET) returns the 10 Oct 2025 FARTCOIN crash as a story, with the four real testnet top-ups from a live replay on 1 Dec 2026. It is demo output (`executedLive: false`). `GET /api/verify` re-reads those transactions from Solana devnet, NEAR testnet, EVM testnets and Tidepool status.

### 7.4 Watch the public demo account and its decision log

```bash
DEMO=$(curl -s $H/api/status | jq -r .demoWallet)
curl -s $H/api/account/$DEMO | jq '.positions[] | select(.closed_at == null) | {market, side, action: .live.decision.action, health: .live.assessment.health, inputs: .live.inputs}'
curl -s "$H/api/log/$DEMO?limit=8" | jq '.events[] | {at, title}'
```

### 7.5 Phoenix on mainnet: the zero-spend dry run

```bash
curl -s "$H/api/mainnet/simulate?trader=H6vnSMKRdy3rzE4ogpCnyd685ovxXUNfdRyxG93gJA4Z" | jq '{dryRun, signed, spent, decisions: [.decisions[] | {venue, market, action, amount}], quotes: [.quotes[] | {origin: .originLabel, out: .amountOut, fee: .feeUsd, eta: .etaSeconds, dry: .dry}]}'
```

### 7.6 Guard your own throwaway wallet end to end

```bash
KEDGE_URL=$H node scripts/agent-demo.mjs
```

Faucet → one-tx setup (account, deposit, delegate) → signed `save-guard` → signed `open-position` → read account and log. The signed-message format is in [`public/llms.txt`](public/llms.txt) (served at `/llms.txt`).

### 7.7 One-shot check of every agent endpoint

```bash
KEDGE_URL=$H node scripts/agent-check.mjs
```

## 8. Architecture and tech stack

- Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Phosphor icons. Node 24 (uses `node:sqlite`). Deployed on Railway.
- `src/lib/risk/engine.ts` is the pure risk engine; tests: `npm test`. `npm run typecheck` must pass.
- `src/server/*` is server-only. The browser never talks to CoinGecko or an RPC.
- Shared server state goes through `shared()` in `src/server/global.ts`.
- Secrets come from the environment only (`.env.example`). Never log, return or commit them.
- CoinGecko: Pro base, header `x-cg-pro-api-key`, cache in `src/server/coingecko.ts`. Only endpoints the product uses.
- Solana: `@solana/web3.js`, `@solana/spl-token`, Wallet Standard, `@velocity-exchange/sdk`. EVM wallets: wagmi + viem.
- The keeper starts from `src/instrumentation.ts`; top-ups run through a single queue.
- Times in the UI are the viewer's local zone. Long addresses are truncated with an ellipsis and a copy button.
- Official CoinGecko / Velocity / Phoenix marks live in `public/brand/` (see SOURCE.txt). Do not recolor them.

## 9. Hackathon

Superteam × CoinGecko "Long Tail" — Trading & Financial Markets with CoinGecko Data (1–15 Dec 2026), **Trading track**: tools that help traders manage positions on Solana, with the numbers right and the risk visible.
