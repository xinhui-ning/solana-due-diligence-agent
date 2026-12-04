import type { TokenDossier } from "./types";

// ---------------------------------------------------------------------------
// FIXTURE MODE
// Used when COINGECKO_API_KEY is not set. This is a *real-data snapshot* of
// Jupiter (JUP) on Solana, compiled on 2026-12-04 from public figures dated
// 2026-12-03 (CoinGecko market data as reported by CryptoCoinStat/Phantom,
// on-chain holder & authority data via NAVI/GoPlus and TokenToria).
// It is NOT live data — the UI labels it as a fixture everywhere, and setting
// COINGECKO_API_KEY in .env switches the data layer to the live API with no
// code changes.
// ---------------------------------------------------------------------------

export const FIXTURE_ADDRESS = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

const AS_OF = "2026-12-03T00:00:00.000Z";

export const jupFixture: TokenDossier = {
  mode: "fixture",
  fetchedAt: "2026-12-04T00:55:00.000Z",
  snapshotNote:
    "Fixture snapshot (not live): JUP figures dated 2026-12-03, compiled from public CoinGecko data. Set COINGECKO_API_KEY in .env to switch to the live CoinGecko API.",
  identity: {
    name: "Jupiter",
    symbol: "JUP",
    address: FIXTURE_ADDRESS,
    decimals: 6,
    coingeckoId: "jupiter-exchange-solana",
    categories: ["Solana Ecosystem", "DEX", "Aggregator"],
    description:
      "Jupiter is a Solana-based decentralized exchange aggregator that also offers perpetuals trading, a launchpad, and lending services.",
  },
  market: {
    priceUsd: 0.2211,
    marketCapUsd: 734_000_000,
    fdvUsd: 1_517_000_000,
    volume24hUsd: 57_900_000,
    priceChange24hPct: -2.6,
    circulatingSupply: 3_320_000_000,
    totalSupply: 6_860_000_000,
    priceHistory: [{ date: "2026-12-03", priceUsd: 0.2211 }],
  },
  liquidity: {
    totalLiquidityUsd: 4_150_000,
    poolCount: 81,
    topPools: [
      {
        name: "JUP / SOL",
        dex: "Meteora DLMM",
        liquidityUsd: 1_590_000,
        volume24hUsd: null,
      },
    ],
  },
  holders: {
    holdersCount: 825_196,
    top1Pct: 24.8,
    top10Pct: 64.62,
  },
  security: {
    mintAuthorityRevoked: true,
    freezeAuthorityRevoked: true,
    metadataMutable: true,
  },
  comparables: [
    {
      symbol: "SOL",
      name: "Solana",
      address: "So11111111111111111111111111111111111111112",
      priceUsd: 68.16,
      marketCapUsd: 40_400_000_000,
      priceChange24hPct: -3.59,
      top10HolderPct: null,
      totalLiquidityUsd: null,
    },
    {
      symbol: "BONK",
      name: "Bonk",
      address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
      priceUsd: 0.00000203,
      marketCapUsd: 179_000_000,
      priceChange24hPct: -5.79,
      top10HolderPct: 40.57,
      totalLiquidityUsd: 4_800_000,
    },
  ],
  provenance: {
    identity: {
      label: "CoinGecko — Jupiter (JUP) coin page",
      url: "https://www.coingecko.com/en/coins/jupiter-exchange-solana",
      asOf: AS_OF,
    },
    market: {
      label: "CoinGecko market data via CryptoCoinStat (Dec 3, 2026)",
      url: "https://cryptocoinstat.io/en/token/jupiter-exchange-solana",
      asOf: AS_OF,
    },
    liquidity: {
      label: "On-chain pool snapshot via NAVI (GoPlus data, Dec 3, 2026)",
      url: "https://navi.trade/market/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
      asOf: AS_OF,
    },
    holders: {
      label: "On-chain holder snapshot via TokenToria / GoPlus (Nov 29–Dec 3, 2026)",
      url: "https://tokentoria.com/en/coin/jupiter-exchange-solana/",
      asOf: AS_OF,
    },
    security: {
      label: "On-chain authority check via NAVI rug check (Dec 3, 2026)",
      url: "https://navi.trade/market/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
      asOf: AS_OF,
    },
    comparables: {
      label: "CoinGecko market data via CryptoCoinStat / Phantom (Dec 3, 2026)",
      url: "https://cryptocoinstat.io/en/token/solana",
      asOf: AS_OF,
    },
  },
};
