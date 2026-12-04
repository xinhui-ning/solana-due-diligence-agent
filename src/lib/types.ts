// Core data types for the due-diligence dossier.
// Every section carries provenance so the UI can show, next to each number,
// where it came from and when it was captured. This is the product's core
// promise: no number without a source.

export interface Provenance {
  /** Human-readable source label, e.g. "CoinGecko Onchain API — Token Info" */
  label: string;
  /** Deep link a judge can open to verify the figure. */
  url: string;
  /** ISO timestamp of when the data was captured / fetched. */
  asOf: string;
}

export interface PoolInfo {
  name: string;
  dex: string;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
}

export interface ComparableToken {
  symbol: string;
  name: string;
  address: string;
  priceUsd: number | null;
  marketCapUsd: number | null;
  priceChange24hPct: number | null;
  top10HolderPct: number | null;
  totalLiquidityUsd: number | null;
}

export interface TokenDossier {
  /** "live" = fetched from CoinGecko with an API key; "fixture" = bundled snapshot. */
  mode: "live" | "fixture";
  /** Overall capture time for this dossier (ISO). */
  fetchedAt: string;
  /** Explains, in one line, what the data is (shown in the UI banner). */
  snapshotNote: string;

  identity: {
    name: string;
    symbol: string;
    address: string;
    decimals: number | null;
    coingeckoId: string | null;
    categories: string[];
    description: string;
  };

  market: {
    priceUsd: number | null;
    marketCapUsd: number | null;
    fdvUsd: number | null;
    volume24hUsd: number | null;
    priceChange24hPct: number | null;
    circulatingSupply: number | null;
    totalSupply: number | null;
    /** Daily closes (oldest → newest) when the API provides them. */
    priceHistory: { date: string; priceUsd: number }[];
  };

  liquidity: {
    totalLiquidityUsd: number | null;
    poolCount: number | null;
    topPools: PoolInfo[];
  };

  holders: {
    holdersCount: number | null;
    top1Pct: number | null;
    top10Pct: number | null;
  };

  security: {
    /** true = authority revoked (good), false = still active, null = unknown. */
    mintAuthorityRevoked: boolean | null;
    freezeAuthorityRevoked: boolean | null;
    metadataMutable: boolean | null;
  };

  comparables: ComparableToken[];

  /** One provenance entry per report section. */
  provenance: {
    identity: Provenance;
    market: Provenance;
    liquidity: Provenance;
    holders: Provenance;
    security: Provenance;
    comparables: Provenance;
  };
}
