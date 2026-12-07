import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Outfit } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

// Type: Outfit for text, IBM Plex Mono for addresses and numbers.
const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"], weight: ["300", "400", "500", "600", "700", "800"] });
const plex = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500", "600"] });
// Applies the saved theme (or ?theme=dark|light) before paint so dark mode doesn't flash.
const THEME = `try{var q=new URLSearchParams(location.search).get("theme");if(q)localStorage.setItem("kedge:theme",q);if(localStorage.getItem("kedge:theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

const URL_BASE = process.env.PUBLIC_URL || "https://kedge.up.railway.app";
const TITLE = "Kedge: a liquidation guard for long-tail Solana perps";
const DESCRIPTION =
  "Kedge is a liquidation guard for long-tail Solana perps on Velocity and Phoenix. It watches CoinGecko price, volatility, funding and Orca/Meteora/Raydium pool data, and tops up margin cross-chain through NEAR Intents before liquidation. Live keeper top-ups run on Velocity (Solana devnet). Phoenix is watched on mainnet, with a zero-spend dry run; Phoenix has no public perps testnet. Fund top-ups from your EVM wallet or your Solana wallet. The keeper can add margin, never withdraw.";

export const metadata: Metadata = {
  metadataBase: new URL(URL_BASE),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "Kedge",
  keywords: ["Solana", "perps", "liquidation", "CoinGecko API", "NEAR Intents", "Velocity", "Phoenix", "risk", "keeper"],
  openGraph: { type: "website", title: TITLE, description: DESCRIPTION, url: "/", siteName: "Kedge", images: [{ url: "/og.png", width: 1200, height: 630, alt: "Kedge: long-tail perps liquidate in minutes, Kedge gets margin there first. Chart of a guarded long with entry, trigger and liquidation lines" }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/og.png"] },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  alternates: { types: { "text/plain": [{ url: "/llms.txt", title: "llms.txt" }] } },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfcfd" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0c0f" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${outfit.variable} ${plex.variable} antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
      </head>
      <body className="min-h-dvh bg-paper text-ink">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
