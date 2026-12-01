import type { ReactNode } from "react";
/** Official marks from each venue's own site, used to name the perp DEX clearly. Not recolored. */

const V = {
  href: "https://docs.velocity.exchange",
  trade: "https://velocity.exchange",
} as const;
const P = {
  href: "https://docs.phoenix.trade",
  trade: "https://www.phoenix.trade",
} as const;

export function VelocityMark({ wordmark = false, className = "" }: { wordmark?: boolean; className?: string }) {
  return (
    <a href={V.href} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-2 no-underline ${className}`} title="Velocity: Solana perp DEX (docs)">
      <img src="/brand/velocity.svg" alt="" className="h-6 w-6 dark:hidden" />
      <img src="/brand/velocity-dark.svg" alt="" className="hidden h-6 w-6 dark:inline" />
      {wordmark ? (
        <>
          <img src="/brand/velocity-wordmark-light.svg" alt="Velocity" className="h-4 w-auto dark:hidden" />
          <img src="/brand/velocity-wordmark-dark.svg" alt="Velocity" className="hidden h-4 w-auto dark:inline" />
        </>
      ) : (
        <span className="text-[13px] font-medium text-ink">Velocity</span>
      )}
    </a>
  );
}

export function PhoenixMark({ className = "" }: { className?: string }) {
  return (
    <a href={P.href} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-2 no-underline ${className}`} title="Phoenix: Solana perp DEX by Ellipsis Labs (docs)">
      <img src="/brand/phoenix-mark.svg" alt="" className="h-6 w-6" />
      <span className="text-[13px] font-medium text-ink">Phoenix</span>
    </a>
  );
}

export function VelocityLink({ children, docs = true, className = "" }: { children?: ReactNode; docs?: boolean; className?: string }) {
  return (
    <a href={docs ? V.href : V.trade} target="_blank" rel="noopener noreferrer" className={`inline underline decoration-ink/25 underline-offset-[3px] hover:text-ink ${className}`}>
      {children ?? "Velocity"}
    </a>
  );
}

export function PhoenixLink({ children, docs = true, className = "" }: { children?: ReactNode; docs?: boolean; className?: string }) {
  return (
    <a href={docs ? P.href : P.trade} target="_blank" rel="noopener noreferrer" className={`inline underline decoration-ink/25 underline-offset-[3px] hover:text-ink ${className}`}>
      {children ?? "Phoenix"}
    </a>
  );
}
