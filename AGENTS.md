# AGENTS.md

Two audiences: agents that want to **use** Kedge through its API, and agents that **work on** this repo.

## Try it as an agent

Kedge is fully usable over HTTP. Every page in the app is built from these endpoints. Base URL: `https://kedge-production.up.railway.app` (or `http://localhost:3000` locally).

### 1. Read the world (no auth)

```bash
H=https://kedge-production.up.railway.app
curl -s $H/api/status | jq '{keeper: .keeper.cycles, reserve: .treasury.reserveUsdc, oracleAgeHours: .velocity.markets[0].oracleAgeHours}'
curl -s $H/api/markets | jq '.markets[] | {id, price: .signals.price, vol1h: .signals.vol1hPct, grade: .signals.liquidity.grade, mmr: .signals.mmr}'
curl -s "$H/api/backtest?market=FARTCOIN&side=long&leverage=5&days=60" | jq '{liquidatedUnguarded, liquidatedGuarded, saved, spent}'
```

### 2. Watch the public demo account

```bash
DEMO=$(curl -s $H/api/status | jq -r .demoWallet)
curl -s $H/api/account/$DEMO | jq '.positions[] | select(.closed_at == null) | {market, side, decision: .live.decision.action, health: .live.assessment.health, odds: .live.assessment.liqProbability, inputs: .live.inputs}'
curl -s "$H/api/log/$DEMO?limit=10" | jq '.events[] | {at, title}'
```

### 3. Guard your own (throwaway) wallet end to end

`scripts/agent-demo.mjs` does the whole flow with a fresh devnet keypair (saved to `agent-wallet.json`, never printed):

```bash
npm install
KEDGE_URL=$H node scripts/agent-demo.mjs
```

It calls, in order:

| Step | Call | What happens |
| --- | --- | --- |
| Faucet | `POST /api/faucet {wallet, sol:true}` | 1,000 Velocity dUSDT + up to 0.05 devnet SOL |
| Setup | `POST /api/tx/setup {wallet, deposit:200}` → sign → `POST /api/tx/send {wallet, kind:"setup", tx}` | One tx: create the Velocity account, deposit, set Kedge's keeper as delegate |
| Guard | `POST /api/guard {message, signature}` | Signed message (`save-guard`), caps: max per top-up ≤ 50, 24 h cap ≤ 200 |
| Position | `POST /api/positions {message, signature}` | Signed message (`open-position`), paper FARTCOIN long 3×, 50 dUSDT |
| Read | `GET /api/account/{wallet}`, `GET /api/log/{wallet}` | Live decision with every input; log with receipts |

To see a real cross-chain top-up on your own account, save the guard again with `shadowPct: -29` (the keeper then sees the price 29% lower; labelled "shadow" everywhere). Within ~15 s the keeper decides `top_up`, and in ~30–60 s the log shows four receipts: Tidepool quote, NEAR payment, settlement + Solana payout, Velocity deposit. Set `shadowPct` back to 0 afterwards.

Signed-message format and the full endpoint list: [`public/llms.txt`](https://kedge-production.up.railway.app/llms.txt).

## Working on this repo

- Next.js 16 App Router, TypeScript, Tailwind 4. Node 24 (uses `node:sqlite`).
- `src/lib/risk/engine.ts` is the pure risk engine; tests: `npm test`. `npm run typecheck` must pass.
- `src/server/*` is server-only. The browser never talks to an RPC: it gets unsigned transactions from `/api/tx/*` and sends signed ones back through `/api/tx/send`.
- Shared server state goes through `shared()` in `src/server/global.ts` (instrumentation and routes load modules separately).
- Secrets come from the environment only (`.env.example`). Never log, return or commit them.
- Every number the UI shows about money or risk must come from an API response; times are shown in the viewer's local zone.
