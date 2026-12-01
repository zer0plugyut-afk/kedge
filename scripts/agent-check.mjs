#!/usr/bin/env node
/** Hit every agent-facing endpoint on a running Kedge and print pass/fail. Usage: KEDGE_URL=https://… node scripts/agent-check.mjs */
const B = (process.env.KEDGE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const ok = (c) => c >= 200 && c < 400;
let failed = 0;
async function check(name, path, { method = "GET", body, test } = {}) {
  const t0 = Date.now();
  try {
    const res = await fetch(B + path, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => null);
    const extra = test ? test(json, res.status) : null;
    const pass = ok(res.status) && extra !== false;
    if (!pass) failed++;
    const detail = extra === false ? "assertion failed" : typeof extra === "string" ? extra : "";
    console.log(`${pass ? "PASS" : "FAIL"}  ${res.status}  ${Date.now() - t0}ms  ${method} ${path}  ${detail}`);
    return json;
  } catch (e) {
    failed++;
    console.log(`FAIL  ERR  ${Date.now() - t0}ms  ${method} ${path}  ${e.message}`);
  }
}
console.log("Kedge agent check against", B);
await check("health", "/api/health", { test: (j) => j?.coingecko?.ok && `sol=${j.coingecko.sol} keeper=${j.keeper?.cycles}` });
await check("chains", "/api/chains", { test: (j) => Array.isArray(j?.live) && j.live.length >= 2 && `live=${j.live.join(",")}` });
await check("coingecko", "/api/coingecko", { test: (j) => Array.isArray(j?.endpoints) && j.endpoints.length >= 7 && `endpoints=${j.endpoints.length} origin=${j.originCalls}` });
await check("signals", "/api/coingecko/signals?market=FARTCOIN", { test: (j) => j?.signals?.price > 0 && `price=${j.signals.price}` });
await check("ohlc", "/api/coingecko/ohlc?market=SOL&days=max", { test: (j) => (j?.candles?.length ?? 0) > 100 && `candles=${j.candles.length} from=${new Date((j.candles[0].time)*1000).toISOString().slice(0,10)}` });
await check("trades", "/api/coingecko/trades?market=FARTCOIN", { test: (j) => j?.pool && `pool=${j.pool.dex} trades=${j.trades?.length}` });
await check("risk", "/api/risk/FARTCOIN", { test: (j) => j?.decision?.action && `action=${j.decision.action} health=${j.decision.assessment?.health?.toFixed?.(1)}` });
await check("demo", "/api/demo/run", { method: "POST", test: (j) => j?.demoOutput === true && j?.executedLive === false && j?.outcome?.unguarded === "liquidated" && `spent=${j.outcome.spent} topUps=${j.outcome.topUps}` });
await check("mainnet", "/api/mainnet/simulate?trader=H6vnSMKRdy3rzE4ogpCnyd685ovxXUNfdRyxG93gJA4Z", { test: (j) => j?.dryRun === true && j?.signed === false && j?.spent === false && Array.isArray(j?.quotes) && `decisions=${j.decisions?.length ?? 0} quotes=${j.quotes?.length ?? 0}` });
await check("verify", "/api/verify", { test: (j) => j?.ok === true && `ok=${j.ok} checked=${j.checked} passed=${j.passed} failed=${j.failed}` });
await check("status", "/api/status", { test: (j) => j?.demoWallet && `demo=${j.demoWallet.slice(0,4)}… reserve=${j.treasury?.reserveUsdc}` });
await check("markets", "/api/markets", { test: (j) => j?.markets?.length >= 8 && `n=${j.markets.length}` });
await check("backtest", "/api/backtest?market=FARTCOIN&side=long&leverage=5&days=60", { test: (j) => j?.saved >= 0 && `unguarded=${j.liquidatedUnguarded} guarded=${j.liquidatedGuarded} saved=${j.saved}` });
console.log(failed ? `\n${failed} failed` : "\nAll passed");
process.exit(failed ? 1 : 0);
