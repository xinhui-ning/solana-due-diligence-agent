import type { ComparableToken, TokenDossier } from "./types";
import { FIXTURE_ADDRESS, jupFixture } from "./fixture";
import { explorerAddressUrl, getTokenAuthorities, getTopHoldersOnChain } from "./chain";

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
  // One retry: the Onchain API occasionally answers a cold request very
  // slowly (a ~97s first response was observed in live testing, which a
  // single 15s attempt turned into a failed report). 30s per attempt with
  // one retry on network errors / 429 / 5xx keeps live reports reliable
  // without masking persistent failures.
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${PRO_BASE}${path}`, {
        headers: {
          accept: "application/json",
          "x-cg-pro-api-key": apiKey(),
        },
        // Dossiers should be fresh; do not let Next cache stale prices.
        cache: "no-store",
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) {
        const err = new Error(`CoinGecko API ${res.status} for ${path.split("?")[0]}`);
        if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
          lastError = err;
          await new Promise((r) => setTimeout(r, 750));
          continue;
        }
        throw err;
      }
      return res.json();
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 750));
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("CoinGecko API request failed");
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
 * Price history: market chart from the coin's CoinGecko id.
 * GET /coins/{id}/market_chart — needs the id, resolved via token info first.
 * Also derives the coin-level 24h price change from the same series: the
 * Onchain Token Info endpoint has no price_change_percentage attribute at
 * all (verified live), so the change is computed from the chart point
 * closest to 24h before the latest point — fully traceable to this data.
 */
export async function getPriceHistory(
  coingeckoId: string,
  days = 30,
): Promise<{ points: { date: string; priceUsd: number }[]; change24hPct: number | null }> {
  const raw = (await cgFetch(
    `/coins/${coingeckoId}/market_chart?vs_currency=usd&days=${days}`,
  )) as { prices?: [number, number][] };
  const prices = raw.prices ?? [];
  const points = prices.map(([ts, price]) => ({
    date: new Date(ts).toISOString().slice(0, 10),
    priceUsd: price,
  }));
  let change24hPct: number | null = null;
  if (prices.length >= 2) {
    const [lastTs, lastPrice] = prices[prices.length - 1];
    const target = lastTs - 24 * 3600 * 1000;
    let ref: [number, number] | null = null;
    for (let i = prices.length - 2; i >= 0; i--) {
      if (prices[i][0] <= target) {
        ref = prices[i];
        break;
      }
      ref = prices[i];
    }
    if (ref && ref[1] > 0) {
      change24hPct = (lastPrice / ref[1] - 1) * 100;
    }
  }
  return { points, change24hPct };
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

/** Coin detail: GET /coins/{id} — categories, description, platform addresses. */
/* eslint-disable @typescript-eslint/no-explicit-any */
async function getCoinDetail(id: string): Promise<{
  categories: string[];
  description: string;
  solanaAddress: string | null;
}> {
  const raw = (await cgFetch(
    `/coins/${id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`,
  )) as any;
  const solanaAddress: string | null =
    raw?.detail_platforms?.solana?.contract_address || raw?.platforms?.solana || null;
  return {
    categories: Array.isArray(raw?.categories) ? raw.categories.filter(Boolean) : [],
    description: typeof raw?.description?.en === "string" ? raw.description.en : "",
    solanaAddress,
  };
}

// Category name → id map from GET /coins/categories (cached per process;
// the list changes slowly and is only used to pick a comparables group).
let categoryMapCache: Map<string, { id: string; name: string }> | null = null;
async function getCategoryMap(): Promise<Map<string, { id: string; name: string }>> {
  if (categoryMapCache) return categoryMapCache;
  const raw = (await cgFetch(`/coins/categories`)) as any[];
  const map = new Map<string, { id: string; name: string }>();
  for (const c of raw ?? []) {
    if (c?.id && c?.name) map.set(String(c.name).toLowerCase(), { id: c.id, name: c.name });
  }
  categoryMapCache = map;
  return map;
}

/**
 * Live comparables: the top tokens (by market cap) in the token's own
 * CoinGecko category — falling back to the Solana Ecosystem category —
 * fetched live via /coins/markets. Only tokens with a Solana mint address
 * are kept. Holder concentration and pool liquidity are NOT available for
 * comparables from these endpoints, so they stay null (unknown) rather
 * than borrowing fixture numbers. Throws on API failure; caller degrades
 * to an empty table.
 */
async function getLiveComparables(
  selfId: string,
  selfAddress: string,
  categories: string[],
): Promise<{ tokens: ComparableToken[]; categoryId: string; categoryName: string }> {
  const map = await getCategoryMap();
  let chosen = { id: "solana-ecosystem", name: "Solana Ecosystem" };
  // Prefer the token's own topical category over the generic
  // "Solana Ecosystem" bucket (which for a memecoin like WIF — whose
  // category list starts with Solana Ecosystem — would otherwise return
  // stablecoins and wrapped majors as "comparables"). The ecosystem
  // category stays as the fallback when nothing else maps.
  for (const name of categories) {
    const hit = map.get(name.toLowerCase());
    if (hit && hit.id !== "solana-ecosystem") {
      chosen = hit;
      break;
    }
  }
  const markets = (await cgFetch(
    `/coins/markets?vs_currency=usd&category=${encodeURIComponent(chosen.id)}&order=market_cap_desc&per_page=10&page=1&price_change_percentage=24h`,
  )) as any[];
  const tokens: ComparableToken[] = [];
  for (const m of markets ?? []) {
    if (tokens.length >= 5) break;
    if (!m?.id || m.id === selfId) continue;
    let address: string | null = null;
    try {
      address = (await getCoinDetail(m.id)).solanaAddress;
    } catch {
      address = null;
    }
    if (!address || address === selfAddress) continue;
    tokens.push({
      symbol: String(m.symbol ?? "?").toUpperCase(),
      name: m.name ?? "Unknown token",
      address,
      priceUsd: num(m.current_price),
      marketCapUsd: num(m.market_cap),
      priceChange24hPct: num(m.price_change_percentage_24h),
      top10HolderPct: null,
      totalLiquidityUsd: null,
    });
  }
  return { tokens, categoryId: chosen.id, categoryName: chosen.name };
}

// --- Dossier assembly -------------------------------------------------------

/* eslint-disable @typescript-eslint/no-explicit-any */
function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : (v as number);
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

/**
 * Holder concentration: Solana RPC first (real top-10 share of total
 * supply, from the largest token accounts), CoinGecko's holders endpoint
 * as fallback — its 404 under our Analyst key is why live reports showed
 * "unknown" here. Returns which source produced the numbers so the
 * provenance line can say so.
 */
async function getHolders(address: string): Promise<{
  holders: { top1Pct: number | null; top10Pct: number | null; holdersCount: number | null };
  source: "rpc" | "coingecko" | "unknown";
}> {
  const onChain = await getTopHoldersOnChain(address);
  if (onChain.top10Pct != null) return { holders: onChain, source: "rpc" };
  const cg = await getTopHolders(address);
  if (cg.top10Pct != null) return { holders: cg, source: "coingecko" };
  return { holders: cg, source: "unknown" };
}

async function liveDossier(address: string): Promise<TokenDossier> {
  const now = new Date().toISOString();
  const infoRaw = (await getTokenInfo(address)) as any;
  const attrs = infoRaw?.data?.attributes ?? {};
  const coingeckoId: string | null = attrs.coingecko_coin_id ?? null;

  const [poolsRaw, holdersRes, chart, authorities] = await Promise.all([
    getTokenPools(address).catch(() => null) as Promise<any>,
    getHolders(address),
    coingeckoId
      ? getPriceHistory(coingeckoId).catch(() => ({ points: [], change24hPct: null }))
      : Promise.resolve({ points: [], change24hPct: null }),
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

  // Coin detail + live comparables (phase 3): categories and description
  // come from /coins/{id}; comparables are the top live tokens in the
  // token's own category (Solana Ecosystem fallback). Any failure degrades
  // to empty — fixture numbers are never mixed into a live dossier.
  let categories: string[] = [];
  let description: string = attrs.description ?? "";
  let comparables: ComparableToken[] = [];
  let comparablesProv = prov("Live comparables unavailable (CoinGecko category fetch failed)");
  if (coingeckoId) {
    try {
      const detail = await getCoinDetail(coingeckoId);
      categories = detail.categories.slice(0, 6);
      if (!description && detail.description) {
        description = detail.description.replace(/<[^>]+>/g, "").slice(0, 300);
      }
      const comp = await getLiveComparables(coingeckoId, address, detail.categories);
      comparables = comp.tokens;
      if (comparables.length > 0) {
        comparablesProv = {
          label: `CoinGecko API — top coins by category "${comp.categoryName}" (live)`,
          url: `https://www.coingecko.com/en/categories/${comp.categoryId}`,
          asOf: now,
        };
      }
    } catch {
      // Keep empty categories/comparables; provenance above says why.
    }
  }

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
      categories,
      description,
    },
    market: {
      priceUsd: num(attrs.price_usd),
      marketCapUsd: num(attrs.market_cap_usd),
      fdvUsd: num(attrs.fdv_usd),
      volume24hUsd: num(attrs.volume_usd?.h24),
      // Token Info has no price_change_percentage attribute; the 24h
      // change is derived from the market-chart series (see getPriceHistory).
      priceChange24hPct: chart.change24hPct,
      circulatingSupply: num(attrs.circulating_supply),
      totalSupply: num(attrs.total_supply),
      priceHistory: chart.points,
    },
    liquidity: {
      totalLiquidityUsd: pools.length ? totalLiquidity : null,
      poolCount: pools.length || null,
      topPools: pools.slice(0, 5),
    },
    holders: holdersRes.holders,
    security: {
      // From the mint account itself, read via public Solana RPC
      // (lib/chain.ts). Metadata mutability is not exposed by the mint
      // account, so it stays unknown rather than guessed.
      mintAuthorityRevoked: authorities.mintAuthorityRevoked,
      freezeAuthorityRevoked: authorities.freezeAuthorityRevoked,
      metadataMutable: null,
    },
    // Live comparables assembled above from the token's CoinGecko
    // category; fixture comparables are NOT reused here to avoid mixing
    // live and snapshot numbers.
    comparables,
    provenance: {
      identity: prov("CoinGecko Onchain API — Token Info"),
      market: prov("CoinGecko Onchain API — Token Info / Market Chart"),
      liquidity: prov("CoinGecko Onchain API — Token Pools"),
      holders:
        holdersRes.source === "rpc"
          ? {
              label: "Solana RPC — largest token accounts (top-10 share of total supply)",
              url: explorerAddressUrl(address),
              asOf: now,
            }
          : holdersRes.source === "coingecko"
            ? prov("CoinGecko Onchain API — Holders")
            : prov("CoinGecko Onchain API — Holders (best effort by plan)"),
      security:
        authorities.mintAuthorityRevoked != null || authorities.freezeAuthorityRevoked != null
          ? {
              label: "Solana RPC — mint account (mint/freeze authority)",
              url: explorerAddressUrl(address),
              asOf: now,
            }
          : prov("Mint/freeze authority lookup failed — unknown"),
      comparables: comparablesProv,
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
