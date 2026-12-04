import type { TokenDossier } from "./types";

// ---------------------------------------------------------------------------
// Deterministic risk engine.
// Pure function of the dossier data: same input → same score, always.
// The LLM (added in a later phase) may *narrate* these results but can never
// change a number. Every flag records the exact value that triggered it and
// the threshold it crossed, so a judge can re-derive the score by hand.
// Score: 0 = lowest risk, 100 = highest risk.
// ---------------------------------------------------------------------------

export interface RiskFlag {
  id: string;
  severity: "high" | "medium" | "low";
  /** Points this flag added to the score. */
  points: number;
  title: string;
  /** The measured value that triggered the flag, e.g. "64.62%". */
  triggeredBy: string;
  /** The rule threshold, e.g. "top-10 share > 50%". */
  rule: string;
}

export interface RiskResult {
  score: number;
  band: "Low" | "Medium" | "High" | "Very high";
  flags: RiskFlag[];
  /** Checks that passed cleanly, shown for balance. */
  passes: string[];
  /** Fields that were unknown — the engine never guesses these. */
  unknowns: string[];
}

function band(score: number): RiskResult["band"] {
  if (score < 25) return "Low";
  if (score < 50) return "Medium";
  if (score < 75) return "High";
  return "Very high";
}

export function assessRisk(d: TokenDossier): RiskResult {
  const flags: RiskFlag[] = [];
  const passes: string[] = [];
  const unknowns: string[] = [];
  let score = 0;
  const add = (f: RiskFlag) => {
    flags.push(f);
    score += f.points;
  };

  // --- Contract authority -------------------------------------------------
  if (d.security.mintAuthorityRevoked === false) {
    add({
      id: "mint-active",
      severity: "high",
      points: 30,
      title: "Mint authority still active — supply can be inflated",
      triggeredBy: "mint authority = active",
      rule: "mint authority not revoked",
    });
  } else if (d.security.mintAuthorityRevoked === true) {
    passes.push("Mint authority revoked — supply cannot be inflated by minting");
  } else {
    unknowns.push("Mint authority status unknown");
  }

  if (d.security.freezeAuthorityRevoked === false) {
    add({
      id: "freeze-active",
      severity: "high",
      points: 25,
      title: "Freeze authority still active — holder wallets can be frozen",
      triggeredBy: "freeze authority = active",
      rule: "freeze authority not revoked",
    });
  } else if (d.security.freezeAuthorityRevoked === true) {
    passes.push("Freeze authority revoked — wallets cannot be frozen");
  } else {
    unknowns.push("Freeze authority status unknown");
  }

  if (d.security.metadataMutable === true) {
    add({
      id: "metadata-mutable",
      severity: "low",
      points: 5,
      title: "Token metadata is mutable — name/symbol/image can be changed",
      triggeredBy: "metadata mutable = true",
      rule: "metadata mutable",
    });
  }

  // --- Holder concentration -------------------------------------------------
  if (d.holders.top10Pct != null) {
    if (d.holders.top10Pct > 50) {
      add({
        id: "top10-concentration",
        severity: "high",
        points: 20,
        title: "Top-10 holders control a majority of supply",
        triggeredBy: `top-10 share = ${d.holders.top10Pct.toFixed(2)}%`,
        rule: "top-10 share > 50%",
      });
    } else if (d.holders.top10Pct > 30) {
      add({
        id: "top10-concentration",
        severity: "medium",
        points: 10,
        title: "Top-10 holders control a large share of supply",
        triggeredBy: `top-10 share = ${d.holders.top10Pct.toFixed(2)}%`,
        rule: "top-10 share > 30%",
      });
    } else {
      passes.push(`Top-10 holder share is ${d.holders.top10Pct.toFixed(2)}% (≤ 30%)`);
    }
  } else {
    unknowns.push("Top-10 holder concentration unknown");
  }

  if (d.holders.top1Pct != null && d.holders.top1Pct > 20) {
    add({
      id: "top1-concentration",
      severity: "medium",
      points: 10,
      title: "Single largest holder can move the market alone",
      triggeredBy: `largest holder = ${d.holders.top1Pct.toFixed(1)}%`,
      rule: "largest holder > 20%",
    });
  }

  // --- Liquidity ------------------------------------------------------------
  if (d.liquidity.totalLiquidityUsd != null) {
    const liq = d.liquidity.totalLiquidityUsd;
    if (liq < 100_000) {
      add({
        id: "thin-liquidity",
        severity: "high",
        points: 25,
        title: "On-chain liquidity is very thin — exits will slip badly",
        triggeredBy: `total pool liquidity = $${liq.toLocaleString()}`,
        rule: "total liquidity < $100k",
      });
    } else if (liq < 1_000_000) {
      add({
        id: "thin-liquidity",
        severity: "medium",
        points: 15,
        title: "On-chain liquidity is shallow",
        triggeredBy: `total pool liquidity = $${liq.toLocaleString()}`,
        rule: "total liquidity < $1M",
      });
    } else if (liq < 5_000_000) {
      add({
        id: "modest-liquidity",
        severity: "low",
        points: 5,
        title: "On-chain liquidity is modest for the market cap",
        triggeredBy: `total pool liquidity = $${liq.toLocaleString()}`,
        rule: "total liquidity < $5M",
      });
    } else {
      passes.push(`On-chain liquidity is $${liq.toLocaleString()} (≥ $5M)`);
    }

    // Pool concentration: one pool holding most liquidity is fragile.
    const top = d.liquidity.topPools[0];
    if (top?.liquidityUsd != null && liq > 0 && top.liquidityUsd / liq > 0.5) {
      add({
        id: "pool-concentration",
        severity: "medium",
        points: 10,
        title: "Liquidity concentrated in a single pool",
        triggeredBy: `top pool = ${((top.liquidityUsd / liq) * 100).toFixed(1)}% of liquidity`,
        rule: "top pool share > 50%",
      });
    }
  } else {
    unknowns.push("Liquidity unknown");
  }

  // --- Dilution ---------------------------------------------------------------
  if (d.market.circulatingSupply != null && d.market.totalSupply != null && d.market.totalSupply > 0) {
    const ratio = (d.market.circulatingSupply / d.market.totalSupply) * 100;
    if (ratio < 50) {
      add({
        id: "dilution",
        severity: "medium",
        points: 10,
        title: "Less than half the supply circulates — future unlocks can dilute",
        triggeredBy: `circulating = ${ratio.toFixed(1)}% of total supply`,
        rule: "circulating ratio < 50%",
      });
    } else {
      passes.push(`Circulating supply is ${ratio.toFixed(1)}% of total`);
    }
  }

  // --- Market behaviour ---------------------------------------------------------
  if (d.market.priceChange24hPct != null) {
    const move = Math.abs(d.market.priceChange24hPct);
    if (move > 15) {
      add({
        id: "volatility",
        severity: "medium",
        points: 10,
        title: "Extreme 24h price move",
        triggeredBy: `24h change = ${d.market.priceChange24hPct.toFixed(1)}%`,
        rule: "|24h change| > 15%",
      });
    } else if (move > 8) {
      add({
        id: "volatility",
        severity: "low",
        points: 5,
        title: "Large 24h price move",
        triggeredBy: `24h change = ${d.market.priceChange24hPct.toFixed(1)}%`,
        rule: "|24h change| > 8%",
      });
    }
  }

  if (
    d.market.volume24hUsd != null &&
    d.market.marketCapUsd != null &&
    d.market.marketCapUsd > 0
  ) {
    const turnover = (d.market.volume24hUsd / d.market.marketCapUsd) * 100;
    if (turnover < 2) {
      add({
        id: "low-turnover",
        severity: "low",
        points: 5,
        title: "Low trading turnover relative to market cap",
        triggeredBy: `24h volume / market cap = ${turnover.toFixed(2)}%`,
        rule: "turnover < 2%",
      });
    }
  }

  score = Math.min(100, score);
  return { score, band: band(score), flags, passes, unknowns };
}

/**
 * Deterministic memo narrative. Built only from dossier numbers and risk
 * flags — this is the placeholder the LLM narration layer will later
 * rephrase (without changing any figure) in phase 2.
 */
export function buildMemo(d: TokenDossier, r: RiskResult): string[] {
  const lines: string[] = [];
  const m = d.market;
  lines.push(
    `${d.identity.name} (${d.identity.symbol}) is a Solana token at ${d.identity.address}. ` +
      (m.priceUsd != null ? `It trades at $${m.priceUsd} ` : "") +
      (m.marketCapUsd != null
        ? `with a market cap of $${m.marketCapUsd.toLocaleString()}.`
        : "."),
  );
  if (r.flags.length === 0) {
    lines.push("The rule engine found no red flags in the available data.");
  } else {
    lines.push(
      `The rule engine scored it ${r.score}/100 (${r.band} risk) from ${r.flags.length} flag(s): ` +
        r.flags.map((f) => `${f.title} (${f.triggeredBy})`).join("; ") +
        ".",
    );
  }
  if (r.passes.length) {
    lines.push(`Checks passed: ${r.passes.join("; ")}.`);
  }
  if (r.unknowns.length) {
    lines.push(`Not assessed (data unavailable): ${r.unknowns.join("; ")}.`);
  }
  lines.push("This memo is generated from the sourced figures above. Not financial advice.");
  return lines;
}
