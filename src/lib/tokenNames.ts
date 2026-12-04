// ---------------------------------------------------------------------------
// Token name resolution — shared types + built-in fallback table.
//
// Holdings arrive from the chain as bare mint addresses. To show a human
// "SYMBOL — Name" instead, the app resolves mints against CoinGecko's
// Solana token list (see lib/tokenList.ts, served via /api/token-names).
// This module holds the small built-in table for major tokens, used when
// the list cannot be fetched (offline, rate-limited) and as an instant
// first pass in the browser. Every entry below was verified against the
// CoinGecko Solana token list snapshot of 2026-12-03 — nothing here is
// guessed, and mints that resolve nowhere keep their truncated address.
// ---------------------------------------------------------------------------

export interface TokenNameInfo {
  name: string;
  symbol: string;
  /** Where the name came from — shown in the UI footnote. */
  source: "coingecko-list" | "builtin";
}

export const BUILTIN_TOKEN_NAMES: Record<string, { name: string; symbol: string }> = {
  So11111111111111111111111111111111111111112: { name: "Wrapped SOL", symbol: "WSOL" },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { name: "USDC", symbol: "USDC" },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { name: "Tether", symbol: "USDT" },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { name: "Jupiter", symbol: "JUP" },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { name: "Bonk", symbol: "BONK" },
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: { name: "dogwifhat", symbol: "WIF" },
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: { name: "Pyth Network", symbol: "PYTH" },
  jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: { name: "Jito", symbol: "JTO" },
  orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE: { name: "Orca", symbol: "ORCA" },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: { name: "Jito Staked SOL", symbol: "JITOSOL" },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: { name: "Marinade Staked SOL", symbol: "MSOL" },
  "7dHbWXmci3dT8UFYWYZweBLXgycu7Y3iL6trKn1Y7ARj": { name: "Lido Staked SOL", symbol: "STSOL" },
  "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh": { name: "Wrapped BTC (Wormhole)", symbol: "WBTC" },
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs": { name: "Ethereum (Wormhole)", symbol: "ETH" },
  MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5: { name: "cat in a dogs world", symbol: "MEW" },
  "27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4": {
    name: "Jupiter Perpetuals Liquidity Provider Token",
    symbol: "JLP",
  },
};

/** Truncated mint for display when no name resolves: `AbCd1234…wXyZ56`. */
export function shortMint(mint: string): string {
  return mint.length > 14 ? `${mint.slice(0, 8)}…${mint.slice(-6)}` : mint;
}
