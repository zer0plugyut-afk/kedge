import type { NextConfig } from "next";

// No framing (clickjacking on a signing flow), no plugins, no MIME sniffing.
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  // The Velocity SDK, web3.js and near-api-js run only in the server (keeper and API routes); keep them out of the bundler.
  agentRules: false,
  devIndicators: false,
  serverExternalPackages: ["@velocity-exchange/sdk", "@solana/web3.js", "@solana/spl-token", "near-api-js", "@coral-xyz/anchor"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
