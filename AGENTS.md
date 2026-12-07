# AGENTS.md

Two audiences: agents that want to **use** Kedge through its API, and agents that **work on** this repo.

## Try it as an agent

Base URL: `http://localhost:3000` (or `KEDGE_URL=<your-deploy-url>`). No API key for reads. Every page in the app is built from these endpoints.

### 1. Confirm the service and CoinGecko are live

```bash
H=${KEDGE_URL:-http://localhost:3000}
curl -s $H/api/health | jq '{ok, keeper: .keeper.cycles, coingecko: .coingecko}'
curl -s $H/api/chains | jq '{live, evmReserve, chains: [.chains[] | {id, live, usdc, note}]}'
curl -s $H/api/coingecko | jq '{attribution, originCalls, cacheHits, endpoints: [.endpoints[].path]}'
```

`GET /api/coingecko` lists every CoinGecko endpoint in use, what it drives, cache stats, and live numbers per market. There are no unused endpoints.

### 2. Read signals, history, trades and a risk decision

```bash
curl -s $H/api/coingecko/signals?market=FARTCOIN | jq '.signals | {price, vol1hPct, liquidity, tradeFlow, fundingRatePct}'
curl -s "$H/api/coingecko/ohlc?market=SOL&days=max" | jq '{days, n: (.candles|length), first: .candles[0].time, last: .candles[-1].close}'
curl -s $H/api/coingecko/trades?market=FARTCOIN | jq '{pool, flow}'
curl -s $H/api/risk/FARTCOIN | jq '{price: .signals.price, action: .decision.action, health: .decision.assessment.health, odds: .decision.assessment.liqProbability, reasons: .decision.reasons}'
```

`GET /api/risk/:market` runs `decide()` on a standard paper long (5×, 100 dUSDT, default guard) at the live CoinGecko price. It does not touch an account.

### 3. The narrated demo, then verify the transactions on chain

```bash
curl -s -X POST $H/api/demo/run | jq '{title, executedLive, demoOutput, outcome, hops: [.topUps[].hops[].url]}'
curl -s $H/api/verify | jq '{ok, checked, passed, failed}'
```

`POST /api/demo/run` (also GET) returns the 10 Oct 2025 FARTCOIN crash as a story, with the four real testnet top-ups from a live replay on 1 Dec 2026. **It does not move funds and does not start a new replay** (`executedLive: false`, `demoOutput: true`). `GET /api/verify` re-reads those transactions (and the program proofs) from Solana devnet, NEAR testnet, EVM testnets and Tidepool status.

### 4. Watch the public demo account

```bash
DEMO=$(curl -s $H/api/status | jq -r .demoWallet)
curl -s $H/api/account/$DEMO | jq '.positions[] | select(.closed_at == null) | {market, side, action: .live.decision.action, health: .live.assessment.health, inputs: .live.inputs}'
curl -s "$H/api/log/$DEMO?limit=8" | jq '.events[] | {at, title}'
```

### 5. Guard your own throwaway wallet end to end

```bash
KEDGE_URL=$H node scripts/agent-demo.mjs
```

Faucet → one-tx setup (account, deposit, delegate) → signed `save-guard` → signed `open-position` → read account and log. Details of the signed-message format are in [`public/llms.txt`](public/llms.txt) (served at `/llms.txt`).

### 6. One-shot check of every agent endpoint

```bash
KEDGE_URL=$H node scripts/agent-check.mjs
```

### 7. Mainnet dry run (never spends)

```bash
curl -s "$H/api/mainnet/simulate?trader=H6vnSMKRdy3rzE4ogpCnyd685ovxXUNfdRyxG93gJA4Z" | jq '{dryRun, signed, spent, decisions: [.decisions[] | {venue, market, action, amount}], quotes: [.quotes[] | {origin: .originLabel, out: .amountOut, fee: .feeUsd, eta: .etaSeconds, dry: .dry}]}'
```

The in-app Testnet/Mainnet switch is a zero-spend dry run: live Phoenix and Velocity positions, the same CoinGecko `decide()` engine, and 1Click quotes with `dry: true`. It never signs or sends a mainnet transaction.

## Working on this repo

- Next.js 16 App Router, TypeScript, Tailwind 4. Node 24 (uses `node:sqlite`).
- `src/lib/risk/engine.ts` is the pure risk engine; tests: `npm test`. `npm run typecheck` must pass.
- `src/server/*` is server-only. The browser never talks to CoinGecko or an RPC.
- Shared server state goes through `shared()` in `src/server/global.ts`.
- Secrets come from the environment only (`.env.example`). Never log, return or commit them.
- CoinGecko: Pro base, header `x-cg-pro-api-key`, cache in `src/server/coingecko.ts`. Adding an endpoint that the product does not use is not wanted.
- Times in the UI are the viewer's local zone. Long addresses are truncated with an ellipsis and a copy button.

- Kedge is a guard for both [Velocity](https://docs.velocity.exchange) and [Phoenix](https://docs.phoenix.trade). Live keeper top-ups run on Velocity (Solana devnet, a perp DEX forked from Drift), as a deposit-only delegate. Phoenix is watched on mainnet (live margin, markets and funding) with a zero-spend dry run. Phoenix has no public perps testnet, so top-ups there are shown as a dry run. Do not imply mainnet fills or spent top-ups on Phoenix.
- **On mainnet:** Velocity runs the hands-free guard on testnet today. Phoenix (mainnet only, no devnet or testnet) is guarded through `programs/kedge-phoenix-guard`, a Rust/Pinocchio program built on `phoenix-rise` CPI. A per-user PDA owns the Phoenix trader account, and the user's wallet is the position authority. The keeper's only instruction is `keeper_deposit`: vault → Ember → Phoenix margin, within the per-top-up and daily caps. Only the user can withdraw, and only to their own USDC account. It is tested on LiteSVM against Phoenix's real programs (`cargo build-sbf && PHOENIX_MAINNET_BPF_PROGRAMS=1 RISE_SDK_LOCALNET_REQUIRE_PROGRAMS=1 cargo test` in that folder). It is **not deployed** and needs an audit and real funds. Never deploy it or send to mainnet from this repo. Don't add a keeper withdraw or trade path. Keep `target/` out of git, and never commit a program keypair.
- Default funding path for real users: **your funds, your wallet, one capped signature**. Any injected EVM wallet (MetaMask, Rabby, Coinbase Wallet, Brave, …) on Ethereum, Base or Arbitrum Sepolia. The user signs a one-time capped ERC-20 `approve`; while they are away the keeper may only `transferFrom` up to that cap and the daily limit, then Tidepool delivers dUSDT into **that user's** Velocity account. Remaining allowance: `GET /api/evm/source`. Revoke is `approve(0)`. The keeper can never withdraw from Velocity.
- Solana wallet funding (`fundingSource: "solana"`, `solanaCap`): the user signs an SPL Token Approve of a capped dUSDT allowance (mint `GqmEqYsy8EyvofDpmtFxK8zhYrgWgNokAtYoduQdL7v6`) to the keeper. On a top-up the keeper deposits from the user's token account straight into that user's Velocity account (no Tidepool hop), within the per-top-up and daily caps. Unsigned approve/revoke tx: `POST /api/tx/allowance {wallet, cap}` or `{wallet, revoke: true}`; remaining allowance: `GET /api/tx/allowance?wallet=`. Revoke is an SPL Revoke.
- The shared testnet reserve is a labelled demo/testnet fallback (`fundingSource: "reserve"`). The public demo and `scripts/agent-demo.mjs` use the reserve. Wallet mode requires a live EVM `sourceChain` and `evmAddress`. Catalog: `src/lib/chains.ts`; `GET /api/chains` (includes `evmSpender`). Be honest in the UI about any chain that is not yet funded or wired.
- Privacy mode: a guard's `confidential: true` (default false) makes the keeper's Tidepool quotes use `confidentiality: "basic"` (Confidential Intents). It hides the link between the funding EVM wallet and the Solana payout; the Velocity margin deposit amount stays public on-chain. Confidential top-ups take about one to two minutes longer. The quote's `viewKey` is stored server-side only (`topup_keys` table) and must never be returned by an API, logged or put in a receipt. Confidential receipts omit the EVM address and origin tx and carry `confidential: true`.
- One keeper serves all users. Guard settings, caps, daily budget and the decision log are per wallet. A top-up only ever deposits into that user's Velocity account. Decision-log titles distinguish wallet pulls from the labelled reserve fallback.
- If a wallet already has a Velocity account, setup skips creation and only asks for the deposit-only delegate and limits. The walkthrough (`kedge:onboarding` in localStorage) explains both paths; it is skippable and re-openable from the help button.
- Official CoinGecko / Velocity / Phoenix marks live in `public/brand/` (see SOURCE.txt). Do not recolor them.

- Mainnet mode (`kedge:network` in localStorage) is read-only. `/api/mainnet/simulate` must always set `dry: true` on 1Click and must never broadcast a transaction.
