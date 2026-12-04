import type { TokenDossier } from "./types";
import { FIXTURE_ADDRESS, jupFixture } from "./fixture";
import { explorerAddressUrl, getTokenAuthorities } from "./chain";

// ---------------------------------------------------------------------------
// CoinGecko data layer (server-side only — never import from client code).
//
// Switchable by design:
//  - COINGECKO_API_KEY set  → live CoinGecko Pro API (Analyst plan key)
//  - COINGECKO_API_KEY unset → bundled real-data fixture (JUP snapshot)
//
// The key is read from the environment at request time and is never
// hard-coded, logged, or sent to the browser. All calls go through the
// /api/report route handler.
// ---------------------------------------------------------------------------

const NETWORK = "solana";
const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const PUBLIC_BASE = "https://api.coingecko.com/api/v3";

export function hasApiKey(): boolean {
  return Boolean(process.env.COINGECKO_API_KEY);
}

function apiKey(): string {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("COINGECKO_API_KEY is not set");
  return key;
}

async function cgFetch(path: string): Promise<unknown> {
  const res = await fetch(`${PRO_BASE}${path}`, {
    headers: {
      accept: "application/json",
      "x-cg-pro-api-key": apiKey(),
    },
    // Dossiers should be fresh; do not let Next cache stale prices.
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`CoinGecko API ${res.status} for ${path.split("?")[0]}`);
  }
  return res.json();
}

// --- Individual endpoint wrappers (CoinGecko Onchain API, network=solana) ---

/** Token Info: GET /onchain/networks/{network}/tokens/{address} */
export async function getTokenInfo(address: string): Promise<unknown> {
  return cgFetch(`/onchain/networks/${NETWORK}/tokens/${address}`);
}

/** Token price (onchain): GET /onchain/simple/networks/{network}/token_price/{addresses} */
export async function getOnchainTokenPrice(address: string): Promise<unknown> {
  return cgFetch(`/onchain/simple/networks/${NETWORK}/token_price/${address}`);
}

/** Top pools for a token: GET /onchain/networks/{network}/tokens/{address}/pools */
export async function getTokenPools(address: string): Promise<unknown> {
  return cgFetch(`/onchain/networks/${NETWORK}/tokens/${address}/pools?page=1`);
}

/**
 * Price history: daily market chart from the coin's CoinGecko id.
 * GET /coins/{id}/market_chart — needs the id, resolved via token info first.
 */
export async function getPriceHistory(
  coingeckoId: string,
  days = 30,
): Promise<{ date: string; priceUsd: number }[]> {
  const raw = (await cgFetch(
    `/coins/${coingeckoId}/market_chart?vs_currency=usd&days=${days}`,
  )) as { prices?: [number, number][] };
  return (raw.prices ?? []).map(([ts, price]) => ({
    date: new Date(ts).toISOString().slice(0, 10),
    priceUsd: price,
  }));
}

/**
 * Top holders: CoinGecko does not expose a general top-holders endpoint on
 * every plan, so this is best-effort — it returns null fields when the plan
 * does not provide them, and the risk engine treats null as "unknown"
 * (never as zero). Endpoint shape follows the onchain tokens namespace.
 */
export async function getTopHolders(
  address: string,
): Promise<{ top1Pct: number | null; top10Pct: number | null; holdersCount: number | null }> {
  try {
    const raw = (await cgFetch(
      `/onchain/networks/${NETWORK}/tokens/${address}/holders?top=10`,
    )) as {
      data?: { attributes?: { top1_percentage?: number; top10_percentage?: number; count?: number } };
    };
    const a = raw.data?.attributes;
    return {
      top1Pct: a?.top1_percentage ?? null,
      top10Pct: a?.top10_percentage ?? null,
      holdersCount: a?.count ?? null,
    };
  } catch {
    return { top1Pct: null, top10Pct: null, holdersCount: null };
  }
}

// --- Dossier assembly -------------------------------------------------------

/* eslint-disable @typescript-eslint/no-explicit-any */
function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : (v as number);
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

async function liveDossier(address: string): Promise<TokenDossier> {
  const now = new Date().toISOString();
  const infoRaw = (await getTokenInfo(address)) as any;
  const attrs = infoRaw?.data?.attributes ?? {};
  const coingeckoId: string | null = attrs.coingecko_coin_id ?? null;

  const [poolsRaw, holders, history, authorities] = await Promise.all([
    getTokenPools(address).catch(() => null) as Promise<any>,
    getTopHolders(address),
    coingeckoId ? getPriceHistory(coingeckoId).catch(() => []) : Promise.resolve([]),
    // On-chain authority check via public Solana RPC (phase 2): makes the
    // mint/freeze risk checks real in live mode. Failure → nulls (unknown).
    getTokenAuthorities(address),
  ]);

  const pools = (poolsRaw?.data ?? []).map((p: any) => ({
    name: p.attributes?.name ?? "Unknown pool",
    dex: p.relationships?.dex?.data?.id ?? "unknown-dex",
    liquidityUsd: num(p.attributes?.reserve_in_usd),
    volume24hUsd: num(p.attributes?.volume_usd?.h24),
  }));
  const totalLiquidity = pools.reduce(
    (sum: number, p: { liquidityUsd: number | null }) => sum + (p.liquidityUsd ?? 0),
    0,
  );

  const cgUrl = coingeckoId
    ? `https://www.coingecko.com/en/coins/${coingeckoId}`
    : `https://www.geckoterminal.com/solana/tokens/${address}`;
  const prov = (label: string) => ({ label, url: cgUrl, asOf: now });

  return {
    mode: "live",
    fetchedAt: now,
    snapshotNote: "Live data from the CoinGecko API (Analyst plan). Data by CoinGecko API.",
    identity: {
      name: attrs.name ?? "Unknown token",
      symbol: attrs.symbol ?? "?",
      address,
      decimals: num(attrs.decimals),
      coingeckoId,
      categories: [],
      description: attrs.description ?? "",
    },
    market: {
      priceUsd: num(attrs.price_usd),
      marketCapUsd: num(attrs.market_cap_usd),
      fdvUsd: num(attrs.fdv_usd),
      volume24hUsd: num(attrs.volume_usd?.h24),
      priceChange24hPct: num(attrs.price_change_percentage?.h24),
      circulatingSupply: num(attrs.circulating_supply),
      totalSupply: num(attrs.total_supply),
      priceHistory: history,
    },
    liquidity: {
      totalLiquidityUsd: pools.length ? totalLiquidity : null,
      poolCount: pools.length || null,
      topPools: pools.slice(0, 5),
    },
    holders,
    security: {
      // From the mint account itself, read via public Solana RPC
      // (lib/chain.ts). Metadata mutability is not exposed by the mint
      // account, so it stays unknown rather than guessed.
      mintAuthorityRevoked: authorities.mintAuthorityRevoked,
      freezeAuthorityRevoked: authorities.freezeAuthorityRevoked,
      metadataMutable: null,
    },
    // Live comparables are assembled in a later phase; fixture comparables
    // are NOT reused here to avoid mixing live and snapshot numbers.
    comparables: [],
    provenance: {
      identity: prov("CoinGecko Onchain API — Token Info"),
      market: prov("CoinGecko Onchain API — Token Info / Market Chart"),
      liquidity: prov("CoinGecko Onchain API — Token Pools"),
      holders: prov("CoinGecko Onchain API — Holders (best effort by plan)"),
      security:
        authorities.mintAuthorityRevoked != null || authorities.freezeAuthorityRevoked != null
          ? {
              label: "Solana RPC — mint account (mint/freeze authority)",
              url: explorerAddressUrl(address),
              asOf: now,
            }
          : prov("Mint/freeze authority lookup failed — unknown"),
      comparables: prov("Comparables not yet wired in live mode"),
    },
  };
}

/**
 * Main entry point used by the API route.
 * Fixture mode only covers the bundled JUP snapshot; any other address in
 * fixture mode returns a clear error instead of fabricated numbers.
 */
export async function getDossier(address: string): Promise<TokenDossier> {
  const trimmed = address.trim();
  if (!hasApiKey()) {
    if (trimmed === FIXTURE_ADDRESS) return jupFixture;
    throw new Error(
      `Fixture mode: only the bundled JUP snapshot (${FIXTURE_ADDRESS}) is available until COINGECKO_API_KEY is set.`,
    );
  }
  return liveDossier(trimmed);
}

export { PUBLIC_BASE };
