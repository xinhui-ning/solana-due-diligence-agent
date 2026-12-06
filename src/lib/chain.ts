// ---------------------------------------------------------------------------
// On-chain security lookups (server-side only — never import from client
// code; the browser talks to /api/report, which calls this).
//
// Reads the token's mint account directly from a public Solana RPC with
// @solana/web3.js — no API key needed — and reports whether the mint and
// freeze authorities are still active. This is what makes the risk engine's
// two highest-weight checks (30 + 25 points) real in live mode instead of
// "unknown".
//
// null semantics match the rest of the codebase: null = unknown (RPC failed
// or the account is not a parsed SPL mint) — never guessed.
// ---------------------------------------------------------------------------

import { Connection, PublicKey } from "@solana/web3.js";

const RPC_URL = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";

export interface TokenAuthorities {
  /** true = authority is null on-chain (revoked), false = still active. */
  mintAuthorityRevoked: boolean | null;
  freezeAuthorityRevoked: boolean | null;
  /** Raw authority addresses (null when revoked), for display/debugging. */
  mintAuthority: string | null;
  freezeAuthority: string | null;
}

let cached: Connection | null = null;
function connection(): Connection {
  if (!cached) {
    cached = new Connection(RPC_URL, "confirmed");
  }
  return cached;
}

export async function getTokenAuthorities(mintAddress: string): Promise<TokenAuthorities> {
  const unknown: TokenAuthorities = {
    mintAuthorityRevoked: null,
    freezeAuthorityRevoked: null,
    mintAuthority: null,
    freezeAuthority: null,
  };
  let pubkey: PublicKey;
  try {
    pubkey = new PublicKey(mintAddress);
  } catch {
    return unknown;
  }
  try {
    const info = await connection().getParsedAccountInfo(pubkey);
    const data = info.value?.data;
    if (!data || typeof data !== "object" || !("parsed" in data)) return unknown;
    const parsed = (data as { parsed?: { type?: string; info?: Record<string, unknown> } }).parsed;
    if (parsed?.type !== "mint" || !parsed.info) return unknown;
    const mintAuthority = (parsed.info.mintAuthority as string | undefined) ?? null;
    const freezeAuthority = (parsed.info.freezeAuthority as string | undefined) ?? null;
    return {
      mintAuthorityRevoked: mintAuthority === null,
      freezeAuthorityRevoked: freezeAuthority === null,
      mintAuthority,
      freezeAuthority,
    };
  } catch {
    return unknown;
  }
}

export function explorerAddressUrl(address: string): string {
  return `https://explorer.solana.com/address/${address}`;
}

export interface TopHolders {
  top1Pct: number | null;
  top10Pct: number | null;
  /** Holder count is not cheaply available from RPC (needs a program-accounts scan), so always null here. */
  holdersCount: null;
}

/**
 * Top-10 holder concentration straight from Solana RPC — the replacement
 * for CoinGecko's holders endpoint, which returns 404 under our Analyst
 * hackathon key (so live reports currently show "unknown" here).
 *
 * getTokenLargestAccounts returns the 20 largest token accounts by balance;
 * percentages are computed against total supply from getTokenSupply. The
 * figures are shares of the largest *token accounts* (an exchange cold
 * wallet or a liquidity-pool account counts as one account) — the report
 * provenance says exactly that, so a reader can re-derive the numbers from
 * any Solana explorer. nulls on any failure (never guessed).
 */
export async function getTopHoldersOnChain(mintAddress: string): Promise<TopHolders> {
  const unknown: TopHolders = { top1Pct: null, top10Pct: null, holdersCount: null };
  let pubkey: PublicKey;
  try {
    pubkey = new PublicKey(mintAddress);
  } catch {
    return unknown;
  }
  try {
    const [largest, supply] = await Promise.all([
      connection().getTokenLargestAccounts(pubkey),
      connection().getTokenSupply(pubkey),
    ]);
    const total = supply.value.uiAmount ?? 0;
    if (total <= 0 || largest.value.length === 0) return unknown;
    const amounts = largest.value
      .map((a) => a.uiAmount ?? 0)
      .sort((a, b) => b - a);
    const top10 = amounts.slice(0, 10).reduce((s, v) => s + v, 0);
    return {
      top1Pct: (amounts[0] / total) * 100,
      top10Pct: (top10 / total) * 100,
      holdersCount: null,
    };
  } catch {
    return unknown;
  }
}
