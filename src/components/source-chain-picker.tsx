"use client";

import { SOURCE_CHAINS, liveEvmSourceChains, type SourceChainId } from "@/lib/chains";
import { Icon } from "./ui/icons";

const DOT: Record<string, string> = {
  "near-testnet": "bg-[#00EC97]",
  "base-sepolia": "bg-[#0052FF]",
  "arb-sepolia": "bg-[#12AAFF]",
  "eth-sepolia": "bg-[#627EEA]",
  "bsc-testnet": "bg-[#F0B90B]",
  "aurora-testnet": "bg-[#78D64B]",
  "solana-devnet": "bg-[#9945FF]",
  "sui-testnet": "bg-[#4DA2FF]",
  "stellar-testnet": "bg-[#000000] dark:bg-white",
  "xrp-testnet": "bg-[#23292F] dark:bg-[#E5E5E5]",
  "btc-testnet": "bg-[#F7931A]",
  "zec-testnet": "bg-[#F4B728]",
  "hypercore-testnet": "bg-[#97FCE4]",
};

/** Pick a live Tidepool source chain; others are listed with an honest reason. */
export function SourceChainPicker({ value, onChange, disabled, evmOnly = false }: { value: SourceChainId; onChange: (id: SourceChainId) => void; disabled?: boolean; evmOnly?: boolean }) {
  const live = evmOnly ? liveEvmSourceChains() : SOURCE_CHAINS.filter((c) => c.live);
  const later = SOURCE_CHAINS.filter((c) => !c.live);
  return (
    <div>
      <div className="mb-2 text-[13px] text-muted">Source chain for top-ups</div>
      <div className="grid grid-cols-2 gap-2">
        {live.map((c) => {
          const on = value === c.id;
          return (
            <button
              key={c.id}
              type="button"
              disabled={disabled}
              onClick={() => onChange(c.id)}
              className={`flex min-w-0 cursor-pointer items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left ring-1 ring-inset transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${on ? "bg-surface text-ink ring-ink/20" : "bg-well text-ink/80 ring-transparent hover:bg-surface hover:ring-ink/[0.07]"}`}
            >
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[c.id] ?? "bg-ink/30"}`} />
              <span className="min-w-0">
                <span className="block truncate text-[13.5px] font-medium">{c.short}</span>
                <span className="block truncate text-[11.5px] text-muted">{c.label}</span>
              </span>
              {on && <Icon name="check" size={14} className="ml-auto shrink-0 text-ink" />}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[12px] leading-[17px] text-muted">{evmOnly ? "Own-wallet pulls run on Ethereum, Base or Arbitrum Sepolia. Tidepool routes that test USDC to Velocity dUSDT on Solana devnet." : "Tidepool routes test USDC to Velocity dUSDT on Solana devnet. Settling on this deployment: " + live.map((c) => c.short).join(", ") + "."}</p>
      {!evmOnly && <details className="mt-2 text-[12px] text-muted">
        <summary className="cursor-pointer select-none text-ink/70 hover:text-ink">Other Tidepool chains, and why they are not selectable yet</summary>
        <ul className="mt-2 space-y-1.5">
          {later.map((c) => (
            <li key={c.id} className="leading-[17px]">
              <b className="font-medium text-ink/80">{c.label}.</b> {c.note}
            </li>
          ))}
        </ul>
      </details>}
    </div>
  );
}
