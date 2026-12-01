import type { Metadata } from "next";
import type { ReactNode } from "react";
import { FlowDiagram, NumberedSteps } from "@/components/diagram";
import { CoinGeckoMark } from "@/components/coingecko-mark";
import { Icon, type IconName } from "@/components/ui/icons";
import { PhoenixLink, PhoenixMark, VelocityLink, VelocityMark } from "@/components/venue-mark";
import { PROOFS, VELOCITY_PROGRAM, DEMO_VELOCITY_USER } from "@/lib/proofs";

export const metadata: Metadata = { title: "Docs · Kedge", description: "How Kedge works: Velocity and Phoenix, your account, delegate access, multi-chain top-ups, how the keeper decides, receipts, and what's simulated." };

const tx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const SECTIONS: { id: string; title: string; icon: IconName }[] = [
  { id: "overview", title: "How it works", icon: "anchor" },
  { id: "on-mainnet", title: "On mainnet", icon: "phoenix" },
  { id: "keeper-users", title: "One keeper, every user", icon: "robot" },
  { id: "venues", title: "Supported venues", icon: "live" },
  { id: "flash", title: "Flash Trade (devnet)", icon: "bolt" },
  { id: "account", title: "Your Velocity account", icon: "wallet" },
  { id: "delegate", title: "Delegate access", icon: "key" },
  { id: "allowance", title: "Source-chain allowance", icon: "lock" },
  { id: "decide", title: "How the keeper decides", icon: "robot" },
  { id: "mainnet", title: "Mainnet path", icon: "eye" },
  { id: "topup", title: "The cross-chain top-up", icon: "bridge" },
  { id: "log", title: "Decision log and receipts", icon: "log" },
  { id: "revoke", title: "How to revoke", icon: "x-circle" },
  { id: "real", title: "What's real, what's simulated", icon: "eye" },
  { id: "agents", title: "Use it as an agent", icon: "plug" },
];

export default function Docs() {
  return (
    <div className="grid gap-8 xl:grid-cols-[220px_minmax(0,1fr)]">
      <nav className="hidden xl:block" aria-label="On this page">
        <div className="sticky top-24 space-y-0.5">
          <div className="mb-2 px-3 text-[12px] text-muted">On this page</div>
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="flex items-center gap-2 rounded-full px-3 py-1.5 text-[13.5px] text-ink/60 hover:bg-ink/[0.04] hover:text-ink">
              <Icon name={s.icon} size={15} /> {s.title}
            </a>
          ))}
        </div>
      </nav>
      <article className="min-w-0 space-y-6">
        <header>
          <h1 className="text-[34px] leading-10 tracking-[-0.045em]">Docs</h1>
          <p className="mt-1 max-w-[68ch] text-[15px] leading-[22px] text-muted">
            Everything Kedge can and can't do with your Velocity account, how it decides, and which parts of this testnet build are real or simulated. Nothing here is hidden behind the UI: every top-up has a transaction for each hop, and every decision keeps its inputs.
          </p>
          <div className="mt-3"><CoinGeckoMark /></div>
        </header>

        <Section id="overview" title="How it works" icon="anchor">
          <p>Long-tail perps (memecoins, new listings) move 10–30% in minutes and their pools are thin, so a position can go from fine to liquidated before you see it. Kedge watches the position with CoinGecko data and, when the risk crosses your line, adds margin from any Tidepool-supported chain before the liquidation price is reached.</p>
          <FlowDiagram
            labels={["every 15 s", "if odds or health cross", "about a minute", "deposit as delegate"]}
            nodes={[
              { icon: "pulse", title: "CoinGecko signals", sub: "price, 5-min volatility, Orca / Meteora / Raydium pools, Phoenix funding", tone: "sky" },
              { icon: "robot", title: "Keeper decides", sub: "health, liquidation odds, your caps", tone: "ink" },
              { icon: "bridge", title: "NEAR Intents", sub: "on testnet: Tidepool, USDC from any Tidepool-supported chain → dUSDT on Solana" },
              { icon: "coins", title: "Keeper receives", sub: "dUSDT lands in the keeper's Solana wallet" },
              { icon: "shield", title: "Margin lands", sub: "deposited into your Velocity account as delegate", tone: "tail" },
            ]}
          />
        </Section>



        <Section id="on-mainnet" title="On mainnet" icon="phoenix">
          <p><b>Today, on testnet:</b> <VelocityLink>Velocity</VelocityLink> runs the hands-free guard on Solana devnet, with Velocity's own deposit-only delegate. <b>On mainnet:</b> <PhoenixLink>Phoenix</PhoenixLink> is guarded through Kedge's own Solana program, <Mono>programs/kedge-phoenix-guard</Mono>. Phoenix has no devnet or testnet, so the program is tested locally on LiteSVM against Phoenix's real programs and official test fixture. It is not deployed. A mainnet launch needs an audit and real funds.</p>
          <NumberedSteps
            steps={[
              { title: "Open a guard (one signature)", body: <>The program creates a guard for your wallet and registers a new Phoenix trader account. That account is owned by a program address (PDA) only the guard can sign for. In the same transaction it makes <b>your wallet the Phoenix position authority</b>, so you keep trading from your own wallet as usual. Phoenix doesn't let an existing trader account change owner, so the guard opens a new one. Move your margin over by withdrawing from your old account into the guard vault, then open positions on the guarded account. Phoenix's own onboarding still applies to it.</> },
              { title: "Fund the vault, set your caps", body: <>Send USDC to the guard vault with a plain transfer. Set a per-top-up cap and a daily cap.</> },
              { title: "The keeper tops up", body: <>When the odds climb, the keeper calls <Mono>keeper_deposit</Mono>. USDC goes from your vault through Ember into your Phoenix margin, and only within your caps.</> },
              { title: "You stay in control", body: <>Only your signature can withdraw, and funds only go back to a USDC account you own. You can change the caps, revoke or rotate the keeper, or close the guard at any time.</> },
            ]}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <Can ok items={["Top up your Phoenix margin from your guard vault, within the per-top-up and daily caps", "Read your account (anyone can)"]} />
            <Can items={["Withdraw: the guard requires your signature, and Phoenix itself refuses the keeper (Incorrect authority)", "Trade: the program has no trade instruction, and Phoenix refuses the keeper's orders", "Change caps, swap the keeper, close the guard, or send funds to any account but yours"]} />
          </div>
          <Box title="How the guard account works" icon="key">
            <p>Two program addresses per user, with no private key: the <b>guard</b> (<Mono>["guard", user]</Mono>) stores you, the keeper, whether it is enabled, the per-top-up cap, the daily cap and today&apos;s spend. The <b>authority</b> (<Mono>["authority", user]</Mono>) is the Phoenix trader wallet. It owns the Phoenix trader account, the USDC guard vault and the Phoenix collateral account, and only the program can sign for it.</p>
            <p className="mt-2">Who signs what: <Mono>init</Mono>, <Mono>user_withdraw</Mono>, <Mono>set_limits</Mono>, <Mono>set_keeper</Mono> and <Mono>close</Mono> are yours. <Mono>keeper_deposit</Mono> is the named keeper&apos;s, only while enabled. Caps are enforced on chain: over the per-top-up cap fails (6002), over the daily cap fails (6003), and the day resets at 00:00 UTC. Revoke with <Mono>set_keeper(…, false)</Mono>. Exit: revoke, <Mono>user_withdraw</Mono> everything to your own USDC account, then <Mono>close</Mono>.</p>
          </Box>
          <Note>Proven in the repo's LiteSVM tests (<Mono>cargo test</Mono> in <Mono>programs/kedge-phoenix-guard</Mono>), against Phoenix, Ember and Hawkeye programs fetched from mainnet. Covered: top-ups within caps, the per-top-up and daily caps, the daily reset, the keeper unable to withdraw, trade or change settings, user-only withdrawals to the user's own account, revoke, and close. Other Solana perp DEXs: <a href="#flash" className="underline decoration-ink/25 underline-offset-[3px]">Flash Trade</a> is now a devnet venue. Jupiter Perps is not supported: it uses owner-signed requests, and its program defines a &quot;CPI not allowed&quot; error.</Note>
        </Section>

        <Section id="keeper-users" title="One keeper, every user" icon="robot">
          <p>One keeper serves every user. It is a single process that, every 15 seconds, reads CoinGecko once per market (shared cache) and then walks each open position. Guard settings, caps, daily budget and the decision log are <b>per wallet</b>. When a top-up fires, the keeper receives dUSDT and deposits it only into <b>that user's</b> Velocity account, as a deposit-only delegate. Another user's account is never credited, and one user's caps never apply to someone else.</p>
        </Section>

        <Section id="venues" title="Supported venues" icon="live">
          <p>Kedge names its perp venues clearly. Trading and top-ups run on one; the other is watched read-only.</p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <VelocityMark />
            <PhoenixMark />
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <Box title="Velocity — trading on devnet" icon="shield">
              <VelocityLink>Velocity</VelocityLink> is a Solana perp DEX, forked from Drift (<a href="https://velocity.exchange" target="_blank" rel="noopener" className="underline decoration-ink/25 underline-offset-[3px]">velocity.exchange</a>, <VelocityLink>docs</VelocityLink>). Kedge opens a Velocity devnet account owned by your wallet, and the keeper deposits dUSDT into it as a deposit-only delegate. The devnet oracle is stale, so Kedge does not send live fills; positions are paper, margin deposits are real.
            </Box>
            <Box title="Phoenix — read-only watch" icon="phoenix">
              <PhoenixLink>Phoenix</PhoenixLink> is a Solana perp DEX by Ellipsis Labs (<a href="https://www.phoenix.trade" target="_blank" rel="noopener" className="underline decoration-ink/25 underline-offset-[3px]">phoenix.trade</a>, <PhoenixLink>docs</PhoenixLink>). It is mainnet-only, so Kedge watches trader margin and CoinGecko-priced markets and does not sign or move funds.
            </Box>
          </div>
          <p className="mt-3 text-[13.5px] leading-[20px] text-ink/75"><a href="#flash" className="underline decoration-ink/25 underline-offset-[3px]">Flash Trade</a> is watched on devnet, and the keeper funds your Flash deposit ledger. Not supported in this build: Drift (paused after the 1 Apr 2026 exploit; Velocity is the fork we execute against) and Jupiter Perps (owner-signed requests, see <a href="#on-mainnet" className="underline decoration-ink/25 underline-offset-[3px]">On mainnet</a>). Mainnet Velocity and Phoenix fills are not sent: the in-app Mainnet switch is a zero-spend dry run (read-only positions, decide(), 1Click quotes with dry: true). See <a href="#mainnet" className="underline decoration-ink/25 underline-offset-[3px]">Mainnet path</a>.</p>
        </Section>

        <Section id="flash" title="Flash Trade (devnet)" icon="bolt">
          <p><a href="https://docs.flash.trade" target="_blank" rel="noopener" className="underline decoration-ink/25 underline-offset-[3px]">Flash Trade</a> is a Solana perp DEX with a public devnet: program <Mono>FTPP4jEW…z4ER4</Mono>, pool <Mono>devnet.1</Mono>, through its v2 SDK. Positions run on a MagicBlock ephemeral rollup. <a href="/app/flash" className="underline decoration-ink/25 underline-offset-[3px]">Flash watch</a> shows a wallet&apos;s positions, margin and Flash deposit ledger. Kedge&apos;s server reads them (cached 15 s), and prices come from CoinGecko.</p>
          <NumberedSteps
            steps={[
              { title: "Turn the keeper on", body: <>Sign a free message on the Flash page. Your caps come from Guard.</> },
              { title: "The keeper funds your ledger", body: <>When <Mono>decide()</Mono> says top up, the keeper calls <Mono>deposit_direct</Mono>. It signs as depositor and pays from its devnet USDC, and your ledger is credited. You sign nothing. USDC already in your ledger counts toward the amount.</> },
              { title: "You tap Add to position", body: <>Ledger USDC isn&apos;t margin until it&apos;s in a position. <Mono>add_collateral_er</Mono> needs your signature or a session key. A Flash session key covers the whole program (it could also close positions or remove collateral), so Kedge doesn&apos;t ask for one. Kedge builds the transaction, you sign, and Kedge relays only that instruction to the rollup.</> },
            ]}
          />
          <Note>Real devnet run: the keeper funded the demo wallet&apos;s ledger with 5 USDC through <Mono>deposit_direct</Mono>, and the owner didn&apos;t sign (<a href="https://explorer.solana.com/tx/4bGf2tBrXoCV91dHsh2gY3mFEewLkEeEVsZ2qBW3obuH56Pu1JDBTVd6cY1qyZjYRwjD95mNhcRmxybZQXsahT4Y?cluster=devnet" target="_blank" rel="noopener" className="underline decoration-ink/25 underline-offset-[3px]">4bGf2t…</a>). Flash&apos;s devnet program currently refuses new positions and adding collateral for everyone (<Mono>InstructionNotAllowed</Mono>), so the add step can&apos;t run end to end there today. Its devnet USDC comes from the public SPL token faucet.</Note>
        </Section>

        <Section id="account" title="Your Velocity account" icon="wallet">
          <p>Connecting a wallet does not, by itself, create a perp account. <b>Set up guard</b> does, and the walkthrough (help button in the top bar) explains the path first. Two cases:</p>
          <div className="grid gap-3 md:grid-cols-2">
            <Box title="New wallet" icon="plus">
              Setup creates a <VelocityLink>Velocity</VelocityLink> devnet perp account <b>owned by your wallet</b>, deposits test dUSDT from Velocity's faucet, and adds Kedge as a deposit-only delegate — typically one transaction — then you approve a capped allowance in your EVM wallet (Ethereum, Base or Arbitrum Sepolia) and sign your limits. The keeper can never withdraw from Velocity.
            </Box>
            <Box title="Existing Velocity account" icon="check">
              If this wallet already has a Velocity account, Kedge skips creation. The setup flow only asks you to add the deposit-only delegate (if it is not already Kedge) and to save your guard limits. Your existing collateral stays yours.
            </Box>
          </div>
        </Section>

        <Section id="delegate" title="Delegate access: deposit-only" icon="key">
          <p><VelocityLink>Velocity</VelocityLink> (a Solana perp DEX, forked from Drift) lets an account owner name one <b>delegate</b>. Kedge's keeper is that delegate. The program decides what a delegate may do, not Kedge:</p>
          <div className="grid gap-3 md:grid-cols-2">
            <Can ok items={["Deposit collateral into your account (that's the top-up)", "Read your account (anyone can)"]} />
            <Can items={["Withdraw anything: the program checks the signer is the account authority and refuses a delegate (proof below)", "Change your delegate or close your account: both need your signature"]} />
          </div>
          <Note>
            Kedge never places or cancels orders with its delegate access, though Velocity would allow a delegate to. If you'd rather not trust that, revoke and the keeper can still watch and log, but not top up.
          </Note>
          <Proof
            items={[
              { label: "Keeper deposits a real top-up into the demo account as delegate", sig: PROOFS.delegateDeposit },
              { label: "Keeper tries to withdraw from it: refused (ConstraintHasOne 0x7d1)", sig: PROOFS.refusedWithdraw },
            ]}
          />
          <p className="text-[13px] text-muted">Program <Mono>{VELOCITY_PROGRAM}</Mono> · demo account <Mono>{DEMO_VELOCITY_USER}</Mono></p>
        </Section>

        <Section id="allowance" title="Your funds, your wallet, one capped signature" icon="lock">
          <p>The primary path is a one-time capped ERC-20 <Mono>approve</Mono> from your own EVM wallet (any injected wallet — MetaMask, Rabby, Coinbase Wallet, Brave and others) on Ethereum, Base or Arbitrum Sepolia. You choose the cap and the daily limit. While you are away, the keeper may only <Mono>transferFrom</Mono> up to that cap and your daily limit, then Tidepool delivers dUSDT into <b>that user's</b> Velocity account. Revoke at any time with <Mono>approve(0)</Mono>. The keeper can never withdraw from Velocity. A top-up is also capped per pull (≤ 50) and per rolling 24 hours (≤ 200), and a cooldown stops repeat pulls on the same move.</p>
          <div className="grid gap-3 md:grid-cols-2">
            <Box title="This testnet build" icon="shield">
              Per-user funds, one signature, capped and revocable. Remaining allowance is read on-chain. If your allowance or balance is too low, the default is to use the <b>shared testnet reserve</b> as a clearly labelled demo/testnet fallback (you can turn that off). The public demo account uses the shared reserve.
            </Box>
            <Box title="On mainnet (not built, no spend)" icon="warning" tone="warn">
              The same approve / transferFrom design would apply on mainnet, but this build never signs or sends a mainnet transaction. A mainnet allowance, a live Intents settlement and a mainnet Velocity deposit would require the trader's own funds.
            </Box>
          </div>
        </Section>

        <Section id="decide" title="How the keeper decides" icon="robot">
          <p>Every 15 seconds, for each open position, with one cached CoinGecko read per market shared by all users. The read is more than a price: aggregate vs each DEX pool, depth, 15-minute trade flow, OHLC-history volatility and Phoenix funding all flow into decide().</p>
          <div className="scrollbar-none -mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead>
                <tr className="text-left text-[12px] text-muted">
                  <th className="pb-2 font-normal">Signal</th>
                  <th className="pb-2 font-normal">CoinGecko endpoint</th>
                  <th className="pb-2 font-normal">Used for</th>
                </tr>
              </thead>
              <tbody className="[&_td]:border-t [&_td]:border-ink/[0.05] [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top">
                <tr><td>Price</td><td><Mono>/simple/price</Mono></td><td>Equity, health, distance to liquidation</td></tr>
                <tr><td>Volatility</td><td><Mono>/coins/{"{id}"}/market_chart</Mono> (5-min, 24 h)</td><td>σ per √minute; the larger of the 24 h and last-30-min estimate</td></tr>
                <tr><td>Pool liquidity</td><td><Mono>/onchain/networks/solana/tokens/{"{mint}"}/pools</Mono></td><td>Orca / Meteora / Raydium depth → grade A–D → σ multiplier 1.0–1.6 (+0.15 if a pool moved 5% in an hour)</td></tr>
                <tr><td>Aggregate vs DEX prices</td><td><Mono>/onchain/networks/solana/tokens/{"{mint}"}/pools</Mono></td><td>CoinGecko aggregate vs each Orca / Meteora / Raydium pool price, and the widest cross-pool gap. A 1.5% lead-pool gap or a 1% cross-pool gap raises the σ multiplier.</td></tr>
                <tr><td>Funding</td><td><Mono>/derivatives/exchanges/phoenix</Mono></td><td>Funding cost per day on the position</td></tr>
                <tr><td>Candles</td><td><Mono>/onchain/networks/solana/pools/{"{pool}"}/ohlcv/minute</Mono></td><td>24h charts and crash replays (5-minute)</td></tr>
                <tr><td>OHLC</td><td><Mono>/coins/{"{id}"}/ohlc</Mono> and <Mono>/ohlc/range</Mono></td><td>30-day to max charts (BTC from 2013, SOL from 2020)</td></tr>
                <tr><td>Pool trades</td><td><Mono>/onchain/.../pools/{"{pool}"}/trades</Mono></td><td>15-minute net flow; a large sell burst bumps σ</td></tr>
                <tr><td>History</td><td><Mono>/coins/{"{id}"}/market_chart/range</Mono></td><td>Backtests: hourly to 90 days, daily beyond (BTC from 2013, SOL from 2020)</td></tr>
              </tbody>
            </table>
          </div>
          <div className="rounded-2xl bg-well px-4 py-3.5 font-mono text-[12.5px] leading-[20px]">
            equity = margin + size × (price − entry)
            <br />
            maintenance = size × price × MMR
            <br />
            health = 100 × (1 − maintenance / equity)
            <br />
            odds = 2 × Φ(−|ln(liq / price)| / (σ_eff × √horizon))
          </div>
          <NumberedSteps
            steps={[
              { title: "Hold", body: "Health above your warn line and odds under your limit." },
              { title: "Warn", body: "Health under the warn line: logged, nothing spent." },
              { title: "Top up", body: "Health under the trigger, or odds over the limit (default 15% within 60 minutes). Size = the larger of what brings health back to your target and what halves the odds, capped by your per-top-up limit and what's left of the daily cap." },
              { title: "Blocked", body: "Wanted to top up but a rule said no: guard paused, cooldown, cap used up, reserve too low, or Kedge isn't your delegate. The reason is logged." },
            ]}
          />
          <Note>MMR comes from the venue: Velocity's on-chain perp market account for SOL, BTC and ETH, and Phoenix's live market spec for long-tail markets (maintenance = 1/max leverage × maintenance factor).</Note>
        </Section>


        <Section id="mainnet" title="Mainnet path" icon="eye">
          <p>The Testnet/Mainnet switch in the top bar is persisted in <Mono>localStorage</Mono> (<Mono>kedge:network</Mono>). Mainnet mode is a dry run: Kedge <b>never signs or sends a mainnet transaction</b> and never spends funds. Try it at <a href="/app/mainnet" className="underline decoration-ink/25 underline-offset-[3px]">/app/mainnet</a> or <Mono>GET /api/mainnet/simulate?trader={"{wallet}"}</Mono>.</p>
          <div className="grid gap-3 md:grid-cols-2">
            <Box title="What changes on a live mainnet build" icon="sliders">
              <ul className="list-disc space-y-1 pl-5">
                <li>Solana RPC: devnet → mainnet-beta (sends would go here; this build does not send).</li>
                <li>Velocity program ID stays <Mono>vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P</Mono>, but it is a separate mainnet deployment. Live state is read from <a href="https://data.velocity.exchange" className="underline decoration-ink/25 underline-offset-[3px]">data.velocity.exchange</a>.</li>
                <li>Phoenix is already mainnet-only; the dry run uses the same public trader-state API. Guarding Phoenix uses the Kedge guard program (see <a href="#on-mainnet" className="underline decoration-ink/25 underline-offset-[3px]">On mainnet</a>): tested on LiteSVM, not deployed.</li>
                <li>Cross-chain quotes: Tidepool (testnet of NEAR Intents) → official <a href="https://1click.chaindefuser.com" className="underline decoration-ink/25 underline-offset-[3px]">1Click</a> at <Mono>https://1click.chaindefuser.com</Mono>, always with <Mono>dry: true</Mono>.</li>
                <li>Source-chain allowance on mainnet: the same capped <Mono>approve</Mono> would use mainnet USDC. Not built, and this app never spends on mainnet. On testnet the per-user allowance is already live.</li>
                <li>Oracles: Velocity devnet is stale, so testnet positions stay paper. Velocity mainnet oracles are live; the dry run still prices risk with CoinGecko and reports the venue's own health and liquidation price.</li>
              </ul>
            </Box>
            <Box title="Live today versus what needs funds" icon="shield">
              <p className="mb-2"><b>Live, read-only (zero spend):</b> Phoenix trader state, Velocity mainnet open positions and collateral, the CoinGecko <Mono>decide()</Mono> engine, and real 1Click quotes with <Mono>dry: true</Mono> (amount, fee, ETA, route; no deposit address).</p>
              <p><b>Needs mainnet funds — not built, not run:</b> a mainnet deposit-only Velocity delegate, a live (<Mono>dry: false</Mono>) Intents settlement, and a Solana USDC → Velocity margin deposit. (Testnet already has a per-user capped allowance.)</p>
            </Box>
          </div>
        </Section>

        <Section id="topup" title="The cross-chain top-up" icon="bridge">
          <p>The top-up is built for NEAR Intents. On testnet it runs on <a href="https://www.usetidepool.tech" target="_blank" rel="noopener" className="underline decoration-ink/25 underline-offset-[3px] hover:text-ink">Tidepool</a>. The default is your own wallet: after you approve a cap, the keeper pulls test USDC from Ethereum, Base or Arbitrum Sepolia while you are away, Tidepool routes it to Velocity dUSDT, and the deposit lands only in your account. Receipts for every hop, including the <Mono>transferFrom</Mono>, are in the Decision log. This deployment has also settled reserve-paid top-ups from NEAR, Base, Arbitrum and Ethereum (see <Mono>GET /api/verify</Mono>). Need test tokens? The Tidepool faucet is at the same link.</p>
          <NumberedSteps
            steps={[
              { title: "Quote", body: <>Kedge asks Tidepool for an exact-input quote: test USDC on the source chain you picked → Velocity dUSDT on Solana devnet, paid to the keeper. Receipt: the swap's status record.</> },
              { title: "Pay", body: <>If you approved a cap, the keeper <Mono>transferFrom</Mono>s your wallet into the quote's deposit address, only up to your cap and daily limit. If your allowance or balance is too low and you left the fallback on, the shared testnet reserve pays instead (labelled in the log). Receipt: the origin-chain transaction.</> },
              { title: "Settle", body: <>Tidepool's solver fills the intent on NEAR and pays dUSDT on Solana devnet. Receipts: the NEAR settlement and the Solana payout.</> },
              { title: "Deposit", body: <>The keeper deposits exactly what arrived into your Velocity account, as delegate. Receipt: Solana transaction. Your collateral goes up on chain; the position's margin goes up by the same amount.</> },
            ]}
          />
          <Note>End to end this takes about 45–60 seconds on testnet. Top-ups run one at a time so nonces and balances never race.</Note>
        </Section>

        <Section id="log" title="Decision log and receipts" icon="log">
          <p>The log records each decision when the action changes (and every 30 minutes as a heartbeat), with every input: the price used, CoinGecko price, σ, liquidity grade and multiplier, funding, MMR and its source, margin, size, entry, and on-chain collateral. With those you can recompute health and odds by hand. Each top-up stores its four steps with explorer links. The log is public and read-only at <Mono>GET /api/log/{"{wallet}"}</Mono>.</p>
        </Section>

        <Section id="revoke" title="How to revoke" icon="x-circle">
          <NumberedSteps
            steps={[
              { title: "Open Guard", body: "In the app, go to Guard → Access." },
              { title: "Revoke", body: "Sign one transaction that sets your Velocity delegate back to none." },
              { title: "Done", body: "From the next block the program rejects any deposit Kedge sends. Your positions and collateral don't change. You can also pause the guard (no spending, still logging) without revoking." },
            ]}
          />
        </Section>

        <Section id="real" title="What's real, what's simulated" icon="eye">
          <div className="scrollbar-none -mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead>
                <tr className="text-left text-[12px] text-muted">
                  <th className="pb-2 font-normal">Piece</th>
                  <th className="pb-2 font-normal">Status</th>
                  <th className="pb-2 font-normal">Detail</th>
                </tr>
              </thead>
              <tbody className="[&_td]:border-t [&_td]:border-ink/[0.05] [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top">
                <Row a="CoinGecko data" s="real" d="Live Pro API, cached server-side." />
                <Row a="Velocity account, collateral, delegate" s="real" d="Solana devnet, your wallet signs." />
                <Row a="Top-ups (Tidepool-supported chain → Tidepool → Solana → Velocity)" s="real" d="Testnet transactions from the source chain you picked, linked in the log. Proven on NEAR, Base, Arbitrum and Ethereum." />
                <Row a="Positions" s="paper" d={<>Opened at the live CoinGecko price, margined by your real Velocity collateral. Velocity devnet refuses fills because its oracle is ~46 days stale (<a className="underline" href={tx(PROOFS.staleOracle)} target="_blank" rel="noreferrer">proof</a>).</>} />
                <Row a="Shadow price" s="simulated" d="Optional shift of the price the keeper sees, to rehearse a dump. Labelled wherever it's on." />
                <Row a="Replay a crash" s="simulated prices" d="Historical CoinGecko candles; top-ups can be real or simulated and are labelled." />
                <Row a="Phoenix watch" s="real, read-only" d="Mainnet, public API, nothing signed." />
                <Row a="Source-chain funding" s="real on testnet" d="Primary: your EVM wallet, one capped approve, keeper transferFrom while you are away, into your Velocity account. Shared testnet reserve is a labelled demo/testnet fallback. Revoke with approve(0). The keeper can never withdraw from Velocity." />
              </tbody>
            </table>
          </div>
        </Section>

        <Section id="agents" title="Use it as an agent" icon="plug">
          <p>Everything the UI shows comes from a small JSON API. No key needed to read.</p>
          <pre className="scrollbar-none overflow-x-auto rounded-2xl bg-ink p-4 font-mono text-[12px] leading-5 text-on-ink">{`H=http://localhost:3000   # or H=<your-deploy-url>
curl -s $H/api/status            # keeper, reserves, Velocity oracle age
curl -s $H/api/chains            # Tidepool source chains, live balances, honest caveats
curl -s $H/api/markets           # CoinGecko signals per market
curl -s $H/api/account/<wallet>  # collateral, delegate, positions, live decision
curl -s $H/api/log/<wallet>      # decisions with inputs, top-ups with receipts
curl -s "$H/api/evm/source?chain=base-sepolia&owner=<0x...>"  # allowance and balance
curl -s -X POST $H/api/replay -H 'content-type: application/json' \\
  -d '{"scenario":"fartcoin-2025-10-10","real":false}'`}</pre>
          <p className="text-[13px] text-muted">Live endpoint map: <a className="underline" href="/app/data">CoinGecko data</a>. Full guide: <a className="underline" href="/llms.txt">/llms.txt</a>. Agents can call <Mono>GET /api/health</Mono>, <Mono>/api/chains</Mono>, <Mono>/api/coingecko</Mono>, <Mono>/api/risk/{"{market}"}</Mono>, <Mono>POST /api/demo/run</Mono>, <Mono>GET /api/verify</Mono> and <Mono>GET /api/mainnet/simulate?trader={"{wallet}"}</Mono> (dry run, never spends). Writes that touch an account (guard settings, positions) need a wallet-signed message; setup and revoke are wallet-signed transactions.</p>
        </Section>
      </article>
    </div>
  );
}

function Section({ id, title, icon, children }: { id: string; title: string; icon: IconName; children: ReactNode }) {
  return (
    <section id={id} className="panel scroll-mt-24 space-y-4 rounded-[24px] p-5 text-[14px] leading-[22px] text-ink/80 sm:p-6">
      <h2 className="flex items-center gap-2 text-[21px] tracking-[-0.035em] text-ink">
        <Icon name={icon} size={20} className="text-ink/55" /> {title}
      </h2>
      {children}
    </section>
  );
}
const Mono = ({ children }: { children: ReactNode }) => <code className="rounded bg-well px-1 py-0.5 font-mono text-[12px] break-all">{children}</code>;
const Note = ({ children }: { children: ReactNode }) => <div className="rounded-2xl bg-well px-4 py-3 text-[13px] leading-5 text-ink/70">{children}</div>;
function Can({ ok, items }: { ok?: boolean; items: string[] }) {
  return (
    <div className={`rounded-2xl p-4 ring-1 ring-inset ${ok ? "bg-up/[0.06] ring-up/20" : "bg-down/[0.05] ring-down/20"}`}>
      <div className="mb-2 flex items-center gap-1.5 text-[14px] text-ink">
        <Icon name={ok ? "check-circle" : "x-circle"} size={17} className={ok ? "text-up" : "text-down"} /> The keeper {ok ? "can" : "can't"}
      </div>
      <ul className="space-y-1.5 text-[13px] leading-[19px]">
        {items.map((i) => <li key={i}>{i}</li>)}
      </ul>
    </div>
  );
}
function Box({ title, icon, tone, children }: { title: string; icon: IconName; tone?: "warn"; children: ReactNode }) {
  return (
    <div className={`rounded-2xl p-4 ring-1 ring-inset ${tone === "warn" ? "bg-tail/[0.08] ring-tail/25" : "bg-well ring-ink/[0.05]"}`}>
      <div className="mb-1.5 flex items-center gap-1.5 text-[14px] text-ink"><Icon name={icon} size={16} /> {title}</div>
      <div className="text-[13px] leading-[19px]">{children}</div>
    </div>
  );
}
function Proof({ items }: { items: { label: string; sig: string }[] }) {
  return (
    <div className="grid gap-2 md:grid-cols-2">
      {items.map((p) => (
        <a key={p.sig} href={tx(p.sig)} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-3 rounded-2xl bg-well px-4 py-3 hover:bg-well-2">
          <Icon name="check-circle" size={18} className="text-sky-ink" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] text-ink">{p.label}</span>
            <span className="block truncate font-mono text-[11.5px] text-muted">{p.sig.slice(0, 6)}…{p.sig.slice(-6)}</span>
          </span>
          <Icon name="external" size={14} className="text-ink/40" />
        </a>
      ))}
    </div>
  );
}
function Row({ a, s, d }: { a: string; s: string; d: ReactNode }) {
  const tone = s.startsWith("real") ? "bg-up/10 text-up" : s === "paper" || s.startsWith("custodial") ? "bg-tail/15 text-tail-ink" : "bg-sky/25 text-sky-ink";
  return (
    <tr>
      <td className="text-ink">{a}</td>
      <td><span className={`inline-flex rounded-full px-2 py-0.5 text-[11.5px] whitespace-nowrap ${tone}`}>{s}</span></td>
      <td className="text-ink/70">{d}</td>
    </tr>
  );
}
