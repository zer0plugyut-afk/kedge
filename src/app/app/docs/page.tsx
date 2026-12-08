import type { Metadata } from "next";
import type { ReactNode } from "react";
import { FlowDiagram, NumberedSteps } from "@/components/diagram";
import { CoinGeckoMark } from "@/components/coingecko-mark";
import { Icon, type IconName } from "@/components/ui/icons";
import { PhoenixLink, PhoenixMark, VelocityLink, VelocityMark } from "@/components/venue-mark";
import { PROOFS } from "@/lib/proofs";

export const metadata: Metadata = { title: "Docs · Kedge", description: "How Kedge works: what it protects you from, how the guard decides and tops up, live testnet top-ups on Velocity, the Phoenix mainnet watch and dry run, confidential mode, revoke and safety limits." };

const tx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const SECTIONS: { id: string; title: string; icon: IconName }[] = [
  { id: "what", title: "1. What Kedge is", icon: "anchor" },
  { id: "guard", title: "2. How the guard works", icon: "shield" },
  { id: "velocity", title: "3. Live testnet on Velocity", icon: "coins" },
  { id: "phoenix", title: "4. Phoenix on mainnet", icon: "phoenix" },
  { id: "confidential", title: "5. Confidential mode", icon: "lock" },
  { id: "revoke", title: "6. Revoke and safety limits", icon: "x-circle" },
  { id: "agents", title: "7. For agents", icon: "plug" },
  { id: "architecture", title: "8. How it's built", icon: "stack" },
  { id: "hackathon", title: "9. Hackathon", icon: "target" },
];

const linkCls = "underline decoration-ink/25 underline-offset-[3px] hover:text-ink";

export default function Docs() {
  return (
    <div className="grid gap-8 xl:grid-cols-[240px_minmax(0,1fr)]">
      <nav className="hidden xl:block" aria-label="On this page">
        <div className="sticky top-24 space-y-0.5">
          <div className="mb-2 px-3 text-[12px] text-muted">On this page</div>
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="flex items-center gap-2 rounded-full px-3 py-1.5 text-[13.5px] text-ink/60 hover:bg-ink/[0.04] hover:text-ink">
              <Icon name={s.icon} size={15} className="shrink-0" /> <span className="min-w-0">{s.title}</span>
            </a>
          ))}
        </div>
      </nav>
      <article className="min-w-0 space-y-6">
        <header>
          <h1 className="text-[34px] leading-10 tracking-[-0.045em]">Docs</h1>
          <p className="mt-1 max-w-[68ch] text-[15px] leading-[22px] text-muted">
            What Kedge does, how it protects your position from liquidation, and how you stay in control. Every top-up has a transaction you can check, and every decision keeps the numbers behind it.
          </p>
          <div className="mt-3"><CoinGeckoMark /></div>
        </header>

        <nav className="panel rounded-[24px] p-4 xl:hidden" aria-label="Contents">
          <div className="mb-2 px-1 text-[12px] text-muted">Contents</div>
          <ol className="grid gap-1 sm:grid-cols-2">
            {SECTIONS.map((s) => (
              <li key={s.id} className="min-w-0">
                <a href={`#${s.id}`} className="flex items-center gap-2 rounded-full px-2.5 py-1.5 text-[13.5px] text-ink/70 hover:bg-ink/[0.04] hover:text-ink">
                  <Icon name={s.icon} size={15} className="shrink-0" /> <span className="min-w-0">{s.title}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <Section id="what" title="1. What Kedge is" icon="anchor">
          <p>Long-tail perps (memecoins, new listings) can move 10–30% in minutes, and their pools are thin. A leveraged position can go from healthy to <b className="font-medium text-ink">liquidated</b> before you see it, and your spare USDC is often in a wallet on another chain.</p>
          <p><b className="font-medium text-ink">Kedge is a liquidation guard</b> for <VelocityLink>Velocity</VelocityLink> and <PhoenixLink>Phoenix</PhoenixLink>, two Solana perp exchanges. It watches your position with CoinGecko data and, when the risk crosses the line you set, adds margin for you automatically. Every top-up is capped, written to a log, and something you can stop at any time.</p>
          <div className="grid gap-3 md:grid-cols-2">
            <Box title="Velocity: live testnet" icon="shield">
              <div className="mb-2"><VelocityMark /></div>
              The full guard runs on Solana devnet (a test network), with <b className="font-medium text-ink">real keeper top-ups</b> into your Velocity account. Every step has a real testnet transaction. <a href="#velocity" className={linkCls}>See section 3</a>.
            </Box>
            <Box title="Phoenix: mainnet watch and dry run" icon="phoenix">
              <div className="mb-2"><PhoenixMark /></div>
              Kedge watches <b className="font-medium text-ink">live mainnet</b> trader margin, markets and funding, and runs a <b className="font-medium text-ink">zero-spend dry run</b> of the guard's decision. <a href="#phoenix" className={linkCls}>See section 4</a>.
            </Box>
          </div>
          <FlowDiagram
            labels={["every 15 s", "if odds or health cross", "about a minute", "deposit only"]}
            nodes={[
              { icon: "pulse", title: "CoinGecko signals", sub: "price, short-term volatility, Orca / Meteora / Raydium pools, Phoenix funding", tone: "sky" },
              { icon: "robot", title: "Keeper decides", sub: "health, liquidation odds, your limits", tone: "ink" },
              { icon: "bridge", title: "Your funds move", sub: "from your EVM wallet via Tidepool, or straight from your Solana wallet" },
              { icon: "shield", title: "Margin lands", sub: "added to your Velocity account", tone: "tail" },
            ]}
          />
        </Section>

        <Section id="guard" title="2. How the guard works" icon="shield">
          <Sub title="2.1 Permission to deposit, nothing else">
            <p><VelocityLink>Velocity</VelocityLink> lets an account owner name one helper, called a <b className="font-medium text-ink">delegate</b>. Kedge's keeper is that delegate. Velocity's own program decides what a delegate may do, not Kedge:</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <Can ok items={["Add margin to your account (that's the top-up)", "Read your account (anyone can)"]} />
              <Can items={["Take anything out: Velocity checks who is signing and refuses a delegate", "Change your delegate or close your account: both need your signature"]} />
            </div>
            <div className="mt-3">
              <Proof
                items={[
                  { label: "Kedge adds a real top-up to the demo account", sig: PROOFS.delegateDeposit },
                  { label: "Kedge tries to withdraw from it: refused by Velocity", sig: PROOFS.refusedWithdraw },
                ]}
              />
            </div>
          </Sub>

          <Sub title="2.2 A capped allowance you can revoke">
            <p><b className="font-medium text-ink">Your funds, your wallet, one capped signature.</b> Before Kedge can use any of your money, you approve a spending cap once, in your own wallet. From then on the keeper can only pull up to that cap and your daily limit, and only to add margin to <b className="font-medium text-ink">your</b> account. You can cancel the allowance whenever you like.</p>
          </Sub>

          <Sub title="2.3 The keeper tops up near liquidation">
            <p>The keeper is the automated part of Kedge. Every 15 seconds it checks each open position with fresh CoinGecko data: the price, how fast the price is moving, how deep the trading pools are, recent buying and selling, and funding on Phoenix. One keeper looks after every user, but each wallet has its own settings, limits and log, and a top-up only ever goes into that user's account.</p>
            <div className="mt-3">
              <NumberedSteps
                steps={[
                  { title: "Hold", body: "Your position is healthy. Kedge logs it and spends nothing." },
                  { title: "Warn", body: "Health drops under your warn line. Kedge logs it and spends nothing." },
                  { title: "Top up", body: "Health drops under your trigger, or the chance of liquidation in the next hour goes over your limit. Kedge adds just enough margin to bring health back to your target, within your limits." },
                  { title: "Blocked", body: "A top-up was due, but one of your safety limits said no. Nothing is spent, and the log tells you why." },
                ]}
              />
            </div>
          </Sub>

          <Sub title="2.4 The decision log, including blocked reasons">
            <p>The <a href="/app/log" className={linkCls}>Decision log</a> records each decision and every top-up, with the numbers behind it and a link to each transaction. When a top-up is blocked, the entry shows a badge and a <b className="font-medium text-ink">Why it was blocked</b> line:</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {[
                ["Blocked: guard paused", "You paused the guard, so no top-up was sent."],
                ["Blocked: already in progress", "A top-up is already on its way."],
                ["Blocked: cooldown", "The last top-up was too recent. Kedge waits for your cooldown."],
                ["Blocked: daily limit used", "Your daily limit is used up. The entry says when it frees up."],
                ["Blocked: not enough funds", "Your funding source holds less than the top-up needs."],
                ["Blocked: no deposit permission", "Kedge isn't allowed to deposit into this account yet."],
                ["Blocked: no trading account", "This wallet doesn't have a Velocity account yet."],
              ].map(([b, d]) => (
                <li key={b} className="min-w-0 rounded-2xl bg-well px-3.5 py-2.5">
                  <div className="text-[13px] text-ink">{b}</div>
                  <div className="text-[12.5px] leading-[18px] text-ink/65">{d}</div>
                </li>
              ))}
            </ul>
          </Sub>
        </Section>

        <Section id="velocity" title="3. Live testnet on Velocity" icon="coins">
          <p>On <VelocityLink>Velocity</VelocityLink> you can use the full guard today on Solana devnet, a test network, with <b className="font-medium text-ink">real keeper top-ups</b>: real testnet transactions at every step, adding real test margin to your Velocity account.</p>

          <Sub title="3.1 Set up your guard">
            <p>Connecting a wallet doesn't create a trading account by itself. <b className="font-medium text-ink">Set up guard</b> does, usually in one transaction you sign: it creates your Velocity account (owned by your wallet), adds test dUSDT, and gives Kedge permission to deposit. If your wallet already has a Velocity account, Kedge skips creating one and only asks you to allow deposits and save your limits. The walkthrough (help button in the top bar) explains this first.</p>
          </Sub>

          <Sub title="3.2 Where the money comes from">
            <p>Choose a funding source in the Guard funding step (in the setup wizard or in Guard settings):</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <Box title="Your EVM wallet, via Tidepool" icon="bridge">
                Connect any common EVM wallet (MetaMask, Rabby, Coinbase Wallet, Brave and others) on Ethereum, Base or Arbitrum Sepolia and approve a cap once. When a top-up is due, Kedge pulls up to that cap while you're away. <a href="https://www.usetidepool.tech" target="_blank" rel="noopener" className={linkCls}>Tidepool</a> (the testnet of NEAR Intents) moves it to Solana as dUSDT, and Kedge adds it to your Velocity account. About 45–60 seconds end to end.
              </Box>
              <Box title="Your Solana wallet" icon="wallet">
                Approve a capped dUSDT allowance once in your Solana wallet. When a top-up is due, Kedge moves dUSDT from your wallet straight into your Velocity account in <b className="font-medium text-ink">one transaction</b>, with no bridge.
              </Box>
            </div>
            <Note>You can also pick the shared testnet reserve, a labelled demo fallback that the public demo account uses. With EVM funding, you can leave it on as a backup so a top-up still goes through if your allowance or balance is too low; the log labels it when that happens.</Note>
          </Sub>

          <Sub title="3.3 Proof on testnet">
            <p>In a live replay of the FARTCOIN crash of 10 Oct 2025, the unguarded position was liquidated, and the guarded position survived after four real top-ups totalling 56.43 dUSDT. Try it yourself in <a href="/app/replay" className={linkCls}>Replay a crash</a>.</p>
            <div className="mt-3">
              <Proof
                items={[
                  { label: "Replay top-up 1: added to Velocity", sig: "3SQhaRxSCdHHbK6qfcb3hckAtHehYxsCVDMYZApB89aJYH1wach79fo8gRYcpoEDaEPikYpHRybSf8a313phHF1u" },
                  { label: "Replay top-up 2: added to Velocity", sig: "3jUDpmqUB7BfhXFBb2QJASUNE9Rhdj4tBrF3BD9UVcTYgLxMFNi6suLmWx3v5hYyTLFCHgp6XD9mQBJhhVLXoC3W" },
                  { label: "Replay top-up 3: added to Velocity", sig: "5pA9Z88ZeYKUeXZLKG7U4ZBe32pUTYaNMRkHy6pEa3V21xPe3MrYYquJZ4h3hyqrv4Jv8bx85TdgjLXKwDdTdaH3" },
                  { label: "Replay top-up 4: added to Velocity", sig: "4VAYHvHkioYb8j2foGDWidJbaNFqMTwC4WUSasnED5tc5z8EPBmrSAYpfRCTmH182pJv6zWhur3atJGejRSyi4cj" },
                ]}
              />
            </div>
          </Sub>

          <Sub title="3.4 What's real on Velocity">
            <ul className="list-disc space-y-1.5 pl-5">
              <li><b className="font-medium text-ink">Real:</b> CoinGecko prices and signals, your Velocity account, its margin and Kedge's deposit permission, and every top-up transaction.</li>
              <li><b className="font-medium text-ink">Paper:</b> positions. They open at the live CoinGecko price and are backed by your real Velocity margin, but Velocity's test network isn't accepting trades right now (its price feed is stale), so they aren't traded on the exchange.</li>
              <li><b className="font-medium text-ink">Simulated, always labelled:</b> the shadow price and the prices in crash replays.</li>
            </ul>
          </Sub>
        </Section>

        <Section id="phoenix" title="4. Phoenix on mainnet" icon="phoenix">
          <div className="flex flex-wrap items-center gap-4"><PhoenixMark /></div>
          <p><PhoenixLink>Phoenix</PhoenixLink> runs on Solana mainnet. Kedge works with its live mainnet data in two places:</p>
          <div className="grid gap-3 md:grid-cols-2">
            <Box title="Phoenix watch" icon="eye">
              Live trader margin, markets and funding on Phoenix, priced by CoinGecko. It fills in your connected wallet, or you can paste any address. Read-only: nothing is signed or moved. <a href="/app/phoenix" className={linkCls}>Open Phoenix watch</a>.
            </Box>
            <Box title="Mainnet dry run" icon="eye">
              Switch the top bar to <b className="font-medium text-ink">Mainnet</b>. Kedge reads live Phoenix and Velocity mainnet positions, runs the same risk check as the guard, and shows a real cross-chain quote for a top-up. It's a dry run: nothing is signed, sent or spent. <a href="/app/mainnet" className={linkCls}>Open Mainnet dry run</a>.
            </Box>
          </div>
          <Note>Velocity and Phoenix sit side by side in Kedge: Velocity is where the live testnet guard adds real top-ups, and Phoenix is where you see the guard's reads and decisions on mainnet.</Note>
        </Section>

        <Section id="confidential" title="5. Confidential mode" icon="lock">
          <p>Turn on <b className="font-medium text-ink">Confidential mode</b> in the Guard funding step, next to the EVM network picker. It's off by default, so top-ups are public unless you choose otherwise.</p>
          <ul className="mt-1 list-disc space-y-1.5 pl-5">
            <li><b className="font-medium text-ink">Hidden:</b> which wallet funded the top-up. No public transaction links your EVM wallet to your Solana account, and Kedge's public receipts leave out your EVM address too.</li>
            <li><b className="font-medium text-ink">Still visible:</b> the amount added to your margin. That deposit is a normal on-chain transaction.</li>
            <li><b className="font-medium text-ink">Slower:</b> confidential top-ups usually take one to two minutes longer.</li>
          </ul>
          <Note>Confidential receipts carry a Confidential badge in the decision log.</Note>
        </Section>

        <Section id="revoke" title="6. Revoke and safety limits" icon="x-circle">
          <p>You stay in control. You can stop Kedge in layers, from a pause to removing its access completely:</p>
          <NumberedSteps
            steps={[
              { title: "Pause the guard", body: "In Guard, switch the guard off. Kedge keeps checking and logging, but never tops up." },
              { title: "Revoke deposit permission", body: "In Guard → Access, press Revoke and sign one transaction. Kedge can no longer deposit into your Velocity account. Your positions and margin stay exactly as they are." },
              { title: "Cancel the allowance", body: "For an EVM wallet, press Revoke in the Guard funding step. If your funding source is your Solana wallet, the same Revoke flow adds a step that cancels your Solana allowance. Kedge can no longer pull from that wallet." },
            ]}
          />
          <Sub title="Limits Kedge checks before every top-up">
            <div className="scrollbar-none -mx-1 overflow-x-auto px-1">
              <table className="w-full min-w-[420px] text-[13px]">
                <thead>
                  <tr className="text-left text-[12px] text-muted">
                    <th className="pb-2 font-normal">Limit</th>
                    <th className="pb-2 font-normal">Default</th>
                    <th className="pb-2 font-normal">You can set</th>
                  </tr>
                </thead>
                <tbody className="[&_td]:border-t [&_td]:border-ink/[0.05] [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top">
                  <tr><td className="text-ink">Most per top-up</td><td>25 dUSDT</td><td>1–50 dUSDT</td></tr>
                  <tr><td className="text-ink">Most per 24 hours</td><td>100 dUSDT</td><td>1–200 dUSDT</td></tr>
                  <tr><td className="text-ink">Wait between top-ups</td><td>3 minutes</td><td>1 minute to 24 hours</td></tr>
                  <tr><td className="text-ink">EVM wallet allowance</td><td>50 USDC</td><td>1–1,000 USDC</td></tr>
                  <tr><td className="text-ink">Solana wallet allowance</td><td>50 dUSDT</td><td>1–1,000 dUSDT</td></tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[13px] leading-[19px] text-ink/70">Kedge also sends only one top-up at a time, and checks there are enough funds before it starts. When a limit stops a top-up, the decision log says which one.</p>
          </Sub>
        </Section>

        <Section id="agents" title="7. For agents" icon="plug">
          <p>Everything the app shows comes from a small JSON API, so an AI agent can use Kedge too. No key is needed to read. The examples use <Mono>H=http://localhost:3000</Mono>; swap in your own Kedge address.</p>
          <pre className="scrollbar-none overflow-x-auto rounded-2xl bg-ink p-4 font-mono text-[12px] leading-5 text-on-ink">{`H=http://localhost:3000   # or H=<your-deploy-url>

# 1. Is Kedge and CoinGecko live?
curl -s $H/api/health

# 2. Read market signals and a risk decision
curl -s $H/api/coingecko/signals?market=FARTCOIN
curl -s $H/api/risk/FARTCOIN

# 3. The crash demo (a story with real receipts; moves no funds), then check receipts on chain
curl -s -X POST $H/api/demo/run
curl -s $H/api/verify

# 4. The public demo account and its decision log
DEMO=$(curl -s $H/api/status | jq -r .demoWallet)
curl -s $H/api/account/$DEMO
curl -s "$H/api/log/$DEMO?limit=8"

# 5. Phoenix on mainnet: the zero-spend dry run
curl -s "$H/api/mainnet/simulate?trader=<wallet>"`}</pre>
          <p className="text-[13px] text-muted">Check every agent endpoint in one go: <Mono>KEDGE_URL=$H node scripts/agent-check.mjs</Mono>. Walk a throwaway wallet through setup, guard and a paper position: <Mono>KEDGE_URL=$H node scripts/agent-demo.mjs</Mono>. Full list of endpoints: <a className="underline" href="/llms.txt">/llms.txt</a>. CoinGecko data in use: <a className="underline" href="/app/data">CoinGecko data</a>.</p>
        </Section>

        <Section id="architecture" title="8. How it's built" icon="stack">
          <div className="grid gap-3 md:grid-cols-3">
            <Box title="The app" icon="overview">A web app you open in your browser and connect your wallet to. It only talks to Kedge's own server.</Box>
            <Box title="The keeper" icon="robot">Runs on Kedge's server. Every 15 seconds it reads CoinGecko, checks each position, and sends top-ups within your limits.</Box>
            <Box title="On chain" icon="shield">Your Velocity account and deposit permission live on Solana. Your wallet signs every approval and every revoke.</Box>
          </div>
          <p>Built with Next.js, React and TypeScript. Solana wallets connect through the Solana wallet standard; EVM wallets connect for the capped approval. Cross-chain top-ups go through Tidepool, the testnet of NEAR Intents. All market data comes from the CoinGecko API.</p>
        </Section>

        <Section id="hackathon" title="9. Hackathon" icon="target">
          <p>Kedge is built for the <b className="font-medium text-ink">Superteam × CoinGecko &quot;Long Tail&quot;</b> hackathon, <b className="font-medium text-ink">Trading track</b>: tools that help traders manage positions on Solana, with the numbers right and the risk visible.</p>
        </Section>
      </article>
    </div>
  );
}

function Section({ id, title, icon, children }: { id: string; title: string; icon: IconName; children: ReactNode }) {
  return (
    <section id={id} className="panel scroll-mt-24 space-y-4 rounded-[24px] p-5 text-[14px] leading-[22px] text-ink/80 sm:p-6">
      <h2 className="flex items-start gap-2 text-[21px] leading-7 tracking-[-0.035em] text-ink">
        <Icon name={icon} size={20} className="mt-1 shrink-0 text-ink/55" /> <span className="min-w-0">{title}</span>
      </h2>
      {children}
    </section>
  );
}
function Sub({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2 border-t border-ink/[0.06] pt-4 first:border-t-0">
      <h3 className="text-[16px] leading-6 tracking-[-0.02em] text-ink">{title}</h3>
      <div className="space-y-2">{children}</div>
    </div>
  );
}
const Mono = ({ children }: { children: ReactNode }) => <code className="rounded bg-well px-1 py-0.5 font-mono text-[12px] break-all">{children}</code>;
const Note = ({ children }: { children: ReactNode }) => <div className="rounded-2xl bg-well px-4 py-3 text-[13px] leading-5 text-ink/70">{children}</div>;
function Box({ title, icon, tone, children }: { title: string; icon: IconName; tone?: "warn"; children: ReactNode }) {
  return (
    <div className={`min-w-0 rounded-2xl p-4 ring-1 ring-inset ${tone === "warn" ? "bg-tail/[0.08] ring-tail/25" : "bg-well ring-ink/[0.05]"}`}>
      <div className="mb-1.5 flex items-center gap-1.5 text-[14px] text-ink"><Icon name={icon} size={16} className="shrink-0" /> <span className="min-w-0">{title}</span></div>
      <div className="text-[13px] leading-[19px]">{children}</div>
    </div>
  );
}
function Proof({ items }: { items: { label: string; sig: string }[] }) {
  return (
    <div className="grid gap-2 md:grid-cols-2">
      {items.map((p) => (
        <a key={p.sig} href={tx(p.sig)} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-3 rounded-2xl bg-well px-4 py-3 hover:bg-well-2">
          <Icon name="check-circle" size={18} className="shrink-0 text-sky-ink" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] text-ink">{p.label}</span>
            <span className="block truncate font-mono text-[11.5px] text-muted">{p.sig.slice(0, 6)}…{p.sig.slice(-6)}</span>
          </span>
          <Icon name="external" size={14} className="shrink-0 text-ink/40" />
        </a>
      ))}
    </div>
  );
}
function Can({ ok, items }: { ok?: boolean; items: string[] }) {
  return (
    <div className={`min-w-0 rounded-2xl p-4 ring-1 ring-inset ${ok ? "bg-up/[0.06] ring-up/20" : "bg-down/[0.05] ring-down/20"}`}>
      <div className="mb-2 flex items-center gap-1.5 text-[14px] text-ink">
        <Icon name={ok ? "check-circle" : "x-circle"} size={17} className={ok ? "text-up" : "text-down"} /> The keeper {ok ? "can" : "can't"}
      </div>
      <ul className="space-y-1.5 text-[13px] leading-[19px]">
        {items.map((i) => <li key={i}>{i}</li>)}
      </ul>
    </div>
  );
}
