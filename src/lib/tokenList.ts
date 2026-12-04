// ---------------------------------------------------------------------------
// CoinGecko Solana token list (server-side only).
//
// Primary name source for wallet holdings: CoinGecko's published Solana
// token list at https://tokens.coingecko.com/solana/all.json — a public,
// key-less endpoint (7,025 tokens in the 2026-12-03 snapshot) mapping mint
// address → { name, symbol, decimals }. The list is ~1.6 MB, so it is
// fetched once and cached in module memory for 6 hours; lookups after the
// first are free. If the fetch fails, callers fall back to the built-in
// table in lib/tokenNames.ts — an unresolved mint is never given an
// invented name.
// ---------------------------------------------------------------------------

import { BUILTIN_TOKEN_NAMES, type TokenNameInfo } from "./tokenNames";

const LIST_URL = "https://tokens.coingecko.com/solana/all.json";
const TTL_MS = 6 * 60 * 60 * 1000;

interface CachedList {
  byMint: Map<string, { name: string; symbol: string }>;
  fetchedAt: number;
}

let cache: CachedList | null = null;
let inflight: Promise<CachedList | null> | null = null;

async function loadList(): Promise<CachedList | null> {
  if (cache && Date.now() - cache.fetchedAt < TTL_MS) return cache;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const res = await fetch(LIST_URL, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) return cache; // keep serving a stale list over none
      const raw = (await res.json()) as {
        tokens?: { address?: string; name?: string; symbol?: string }[];
      };
      const byMint = new Map<string, { name: string; symbol: string }>();
      for (const t of raw.tokens ?? []) {
        if (t.address && t.name && t.symbol) {
          byMint.set(t.address, { name: t.name, symbol: t.symbol });
        }
      }
      if (byMint.size === 0) return cache;
      cache = { byMint, fetchedAt: Date.now() };
      return cache;
    } catch {
      return cache;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/**
 * Resolve mint addresses to names. CoinGecko list hits win; built-in
 * majors fill gaps; unknown mints are simply absent from the result.
 */
export async function lookupTokenNames(
  mints: string[],
): Promise<Record<string, TokenNameInfo>> {
  const list = await loadList();
  const out: Record<string, TokenNameInfo> = {};
  for (const mint of mints) {
    const hit = list?.byMint.get(mint);
    if (hit) {
      out[mint] = { ...hit, source: "coingecko-list" };
    } else if (BUILTIN_TOKEN_NAMES[mint]) {
      out[mint] = { ...BUILTIN_TOKEN_NAMES[mint], source: "builtin" };
    }
  }
  return out;
}
