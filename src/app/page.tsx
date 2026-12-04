"use client";

import { useEffect, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import type { TokenDossier } from "@/lib/types";
import type { RiskResult } from "@/lib/risk";
import {
  fetchHoldings,
  resolveHoldingNames,
  type TokenHolding,
  type TokenNameInfo,
} from "@/lib/holdings";
import { shortMint } from "@/lib/tokenNames";

const SAMPLE = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// The ?address= param of a shareable report link, when it holds a valid
// base58 mint; null during prerender and when the param is absent/invalid.
function linkedAddress(): string | null {
  if (typeof window === "undefined") return null;
  const param = new URLSearchParams(window.location.search).get("address")?.trim();
  return param && ADDRESS_RE.test(param) ? param : null;
}

interface ReportResponse {
  dossier: TokenDossier;
  risk: RiskResult;
  memo: string[];
  liveMode: boolean;
}

function fmtUsd(v: number | null, digits = 2): string {
  if (v == null) return "—";
  if (v >= 1) return `$${v.toLocaleString(undefined, { maximumFractionDigits: digits })}`;
  return `$${v.toPrecision(3)}`;
}
function fmtNum(v: number | null): string {
  return v == null ? "—" : v.toLocaleString();
}
function fmtPct(v: number | null): string {
  return v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
}

function Source({ label, url, asOf }: { label: string; url: string; asOf: string }) {
  return (
    <p className="mt-3 text-xs text-zinc-500">
      Source:{" "}
      <a className="underline" href={url} target="_blank" rel="noreferrer">
        {label}
      </a>{" "}
      · as of {new Date(asOf).toLocaleString()}
    </p>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-zinc-500">{label}</dt>
      <dd className="mt-0.5 font-mono text-sm font-medium">{value}</dd>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="mb-3 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default function Home() {
  // Initial input value: the share-link address when present, else the sample.
  const [address, setAddress] = useState(() => linkedAddress() ?? SAMPLE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ReportResponse | null>(null);
  const { connection } = useConnection();
  const { publicKey, connected } = useWallet();
  // Holdings are stored tagged with the wallet they belong to, so switching
  // or disconnecting wallets never shows stale rows: the derived values
  // below only surface state whose tag matches the current wallet, and
  // "loading" is simply "connected but no result for this wallet yet".
  const [holdingsState, setHoldingsState] = useState<{
    wallet: string;
    holdings: TokenHolding[] | null;
    error: string | null;
  } | null>(null);

  // Holdings mode: once a wallet connects, load its SPL token holdings from
  // the chain (public RPC via the wallet-adapter connection) and show them
  // as the default view. Paste-an-address below stays available either way.
  useEffect(() => {
    if (!connected || !publicKey) return;
    const wallet = publicKey.toString();
    let cancelled = false;
    fetchHoldings(connection, publicKey)
      .then((h) => {
        if (!cancelled) setHoldingsState({ wallet, holdings: h, error: null });
      })
      .catch((e) => {
        if (!cancelled)
          setHoldingsState({
            wallet,
            holdings: null,
            error: e instanceof Error ? e.message : "Failed to read holdings",
          });
      });
    return () => {
      cancelled = true;
    };
  }, [connected, publicKey, connection]);

  const walletStr = publicKey?.toString() ?? null;
  const holdings =
    holdingsState && holdingsState.wallet === walletStr ? holdingsState.holdings : null;
  const holdingsError =
    holdingsState && holdingsState.wallet === walletStr ? holdingsState.error : null;
  const holdingsLoading = connected && holdingsState?.wallet !== walletStr;

  // Token names for the holdings rows, resolved after the holdings load:
  // CoinGecko's Solana token list via /api/token-names, built-in majors as
  // fallback (see lib/holdings.ts). Tagged with the wallet like holdings.
  const [namesState, setNamesState] = useState<{
    wallet: string;
    names: Record<string, TokenNameInfo>;
  } | null>(null);
  useEffect(() => {
    if (!holdings || holdings.length === 0 || !walletStr) return;
    let cancelled = false;
    resolveHoldingNames(holdings.map((h) => h.mint)).then((names) => {
      if (!cancelled) setNamesState({ wallet: walletStr, names });
    });
    return () => {
      cancelled = true;
    };
  }, [holdings, walletStr]);
  const holdingNames =
    namesState && namesState.wallet === walletStr ? namesState.names : {};

  // Shareable report links: /?address=<mint> auto-runs the report once on
  // load (also handy for screenshots and for judges opening a demo link).
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current) return;
    autoRan.current = true;
    const param = linkedAddress();
    if (param) {
      // The input already initialised to this address (see useState above);
      // here we only auto-run its report once.
      runReport(param);
    }
    // Run-once on mount by design.
  }, []);

  async function runReport(addr: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/report?address=${encodeURIComponent(addr)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
      setReport(json as ReportResponse);
    } catch (e) {
      setReport(null);
      setError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }

  const d = report?.dossier;
  const r = report?.risk;

  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
      <main className="mx-auto w-full max-w-4xl px-4 py-10">
        <header className="mb-8">
          <h1 className="text-3xl font-bold tracking-tight">Solana Token Due-Diligence Agent</h1>
          <p className="mt-2 max-w-2xl text-zinc-600 dark:text-zinc-400">
            Paste a Solana token address and get a due-diligence memo in which{" "}
            <strong>every number carries its CoinGecko source and timestamp</strong>, and the risk
            score comes from a deterministic rule engine — never from a language model&apos;s guess.
          </p>
          <p className="mt-1 text-xs text-zinc-500">Data by CoinGecko API</p>
        </header>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <WalletMultiButton />
          {connected && publicKey && (
            <span className="text-sm text-zinc-500">
              {publicKey.toString().slice(0, 4)}…{publicKey.toString().slice(-4)} — holdings
              below are read live from the chain.
            </span>
          )}
        </div>

        {connected && (
          <section className="mb-6 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="mb-3 text-base font-semibold">Your holdings</h2>
            {holdingsLoading && <p className="text-sm text-zinc-500">Reading token accounts…</p>}
            {holdingsError && (
              <p className="text-sm text-red-600">Could not read holdings: {holdingsError}</p>
            )}
            {holdings && holdings.length === 0 && (
              <p className="text-sm text-zinc-500">
                No SPL token balances found for this wallet.
              </p>
            )}
            {holdings && holdings.length > 0 && (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-zinc-500">
                    <th className="py-1">Token</th>
                    <th>Balance</th>
                    <th>Program</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {holdings.map((h) => (
                    <tr
                      key={h.tokenAccount}
                      className="border-t border-zinc-100 dark:border-zinc-800"
                    >
                      <td className="py-1.5">
                        {holdingNames[h.mint] ? (
                          <>
                            <span className="font-mono text-xs font-semibold">
                              {holdingNames[h.mint].symbol}
                            </span>{" "}
                            <span className="text-xs">{holdingNames[h.mint].name}</span>
                            <span className="block font-mono text-[11px] text-zinc-400">
                              {shortMint(h.mint)}
                            </span>
                          </>
                        ) : (
                          <span className="font-mono text-xs">{shortMint(h.mint)}</span>
                        )}
                      </td>
                      <td className="font-mono">
                        {h.uiAmount.toLocaleString(undefined, { maximumFractionDigits: 6 })}
                      </td>
                      <td className="text-xs text-zinc-500">{h.program}</td>
                      <td className="text-right">
                        <button
                          onClick={() => {
                            setAddress(h.mint);
                            runReport(h.mint);
                          }}
                          disabled={loading}
                          className="rounded-lg bg-violet-600 px-3 py-1 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-50"
                        >
                          Due diligence
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="mt-3 text-xs text-zinc-500">
              Balances come from the wallet&apos;s parsed token accounts via Solana RPC.
              Token names are resolved from CoinGecko&apos;s Solana token list (built-in
              table for majors as fallback); a mint with no known name keeps its truncated
              address. In fixture mode (no API key configured) only the bundled JUP
              snapshot can be researched — other mints will return an explicit
              fixture-mode error.
            </p>
          </section>
        )}

        <form
          className="flex flex-col gap-3 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            runReport(address.trim());
          }}
        >
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Solana token address, e.g. JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"
            className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-zinc-900 px-5 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {loading ? "Researching…" : "Run due diligence"}
          </button>
        </form>
        <p className="mt-2 text-xs text-zinc-500">
          Try the sample:{" "}
          <button
            className="underline"
            onClick={() => {
              setAddress(SAMPLE);
              runReport(SAMPLE);
            }}
          >
            Jupiter (JUP)
          </button>{" "}
          — until an Analyst API key is configured, the built-in fixture snapshot covers JUP only.
        </p>

        {error && (
          <div className="mt-6 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
            {error}
          </div>
        )}

        {d && r && report && (
          <div className="mt-8 flex flex-col gap-5">
            {d.mode === "fixture" && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
                <strong>Fixture mode.</strong> {d.snapshotNote}
              </div>
            )}

            <Card title={`Risk score — ${r.score}/100 (${r.band})`}>
              <div className="h-3 w-full overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800">
                <div
                  className={`h-full ${r.score < 25 ? "bg-green-500" : r.score < 50 ? "bg-yellow-500" : r.score < 75 ? "bg-orange-500" : "bg-red-600"}`}
                  style={{ width: `${r.score}%` }}
                />
              </div>
              {r.flags.length > 0 && (
                <ul className="mt-4 space-y-2">
                  {r.flags.map((f) => (
                    <li key={f.id} className="rounded-lg bg-red-50 p-3 text-sm dark:bg-red-950/50">
                      <span className="font-medium">🚩 {f.title}</span>
                      <span className="block text-xs text-zinc-500">
                        Triggered by {f.triggeredBy} · rule: {f.rule} · +{f.points} pts
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {r.passes.length > 0 && (
                <ul className="mt-3 space-y-1 text-sm text-green-700 dark:text-green-400">
                  {r.passes.map((p) => (
                    <li key={p}>✓ {p}</li>
                  ))}
                </ul>
              )}
              {r.unknowns.length > 0 && (
                <p className="mt-3 text-xs text-zinc-500">
                  Not assessed (data unavailable — never guessed): {r.unknowns.join("; ")}
                </p>
              )}
            </Card>

            <Card title="Memo">
              <div className="space-y-2 text-sm leading-6">
                {report.memo.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
              <p className="mt-3 text-xs text-zinc-500">
                Narrative generated deterministically from the sourced figures above. The LLM
                narration layer (phase 3) may rephrase this text but cannot change any figure.
              </p>
            </Card>

            <Card title={`Identity — ${d.identity.name} (${d.identity.symbol})`}>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <Stat label="Address" value={`${d.identity.address.slice(0, 8)}…${d.identity.address.slice(-6)}`} />
                <Stat label="Decimals" value={fmtNum(d.identity.decimals)} />
                <Stat label="Categories" value={d.identity.categories.join(", ") || "—"} />
              </dl>
              {d.identity.description && (
                <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">{d.identity.description}</p>
              )}
              <Source {...d.provenance.identity} />
            </Card>

            <Card title="Price & market">
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <Stat label="Price" value={fmtUsd(d.market.priceUsd, 4)} />
                <Stat label="24h change" value={fmtPct(d.market.priceChange24hPct)} />
                <Stat label="Market cap" value={fmtUsd(d.market.marketCapUsd, 0)} />
                <Stat label="FDV" value={fmtUsd(d.market.fdvUsd, 0)} />
                <Stat label="Volume 24h" value={fmtUsd(d.market.volume24hUsd, 0)} />
                <Stat
                  label="Circulating / total"
                  value={`${fmtNum(d.market.circulatingSupply)} / ${fmtNum(d.market.totalSupply)}`}
                />
              </dl>
              <Source {...d.provenance.market} />
            </Card>

            <Card title="Liquidity & pools">
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <Stat label="Total pool liquidity" value={fmtUsd(d.liquidity.totalLiquidityUsd, 0)} />
                <Stat label="Pools tracked" value={fmtNum(d.liquidity.poolCount)} />
              </dl>
              {d.liquidity.topPools.length > 0 && (
                <table className="mt-3 w-full text-left text-sm">
                  <thead>
                    <tr className="text-zinc-500">
                      <th className="py-1">Pool</th>
                      <th>DEX</th>
                      <th>Liquidity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.liquidity.topPools.map((p) => (
                      <tr key={p.name} className="border-t border-zinc-100 dark:border-zinc-800">
                        <td className="py-1">{p.name}</td>
                        <td>{p.dex}</td>
                        <td className="font-mono">{fmtUsd(p.liquidityUsd, 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <Source {...d.provenance.liquidity} />
            </Card>

            <Card title="Holders & security">
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <Stat label="Holders" value={fmtNum(d.holders.holdersCount)} />
                <Stat label="Largest holder" value={d.holders.top1Pct == null ? "—" : `${d.holders.top1Pct}%`} />
                <Stat label="Top-10 share" value={d.holders.top10Pct == null ? "—" : `${d.holders.top10Pct}%`} />
                <Stat
                  label="Mint authority"
                  value={d.security.mintAuthorityRevoked == null ? "Unknown" : d.security.mintAuthorityRevoked ? "Revoked ✓" : "ACTIVE ⚠"}
                />
                <Stat
                  label="Freeze authority"
                  value={d.security.freezeAuthorityRevoked == null ? "Unknown" : d.security.freezeAuthorityRevoked ? "Revoked ✓" : "ACTIVE ⚠"}
                />
                <Stat
                  label="Metadata mutable"
                  value={d.security.metadataMutable == null ? "Unknown" : d.security.metadataMutable ? "Yes" : "No"}
                />
              </dl>
              <Source {...d.provenance.holders} />
              <Source {...d.provenance.security} />
            </Card>

            {d.comparables.length > 0 && (
              <Card title="Comparable Solana tokens">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="text-zinc-500">
                      <th className="py-1">Token</th>
                      <th>Price</th>
                      <th>Market cap</th>
                      <th>24h</th>
                      <th>Top-10</th>
                      <th>Liquidity</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-t border-zinc-100 font-medium dark:border-zinc-800">
                      <td className="py-1">{d.identity.symbol} (this token)</td>
                      <td className="font-mono">{fmtUsd(d.market.priceUsd, 4)}</td>
                      <td className="font-mono">{fmtUsd(d.market.marketCapUsd, 0)}</td>
                      <td className="font-mono">{fmtPct(d.market.priceChange24hPct)}</td>
                      <td className="font-mono">{d.holders.top10Pct == null ? "—" : `${d.holders.top10Pct}%`}</td>
                      <td className="font-mono">{fmtUsd(d.liquidity.totalLiquidityUsd, 0)}</td>
                    </tr>
                    {d.comparables.map((c) => (
                      <tr key={c.address} className="border-t border-zinc-100 dark:border-zinc-800">
                        <td className="py-1">{c.symbol}</td>
                        <td className="font-mono">{fmtUsd(c.priceUsd, 6)}</td>
                        <td className="font-mono">{fmtUsd(c.marketCapUsd, 0)}</td>
                        <td className="font-mono">{fmtPct(c.priceChange24hPct)}</td>
                        <td className="font-mono">{c.top10HolderPct == null ? "—" : `${c.top10HolderPct}%`}</td>
                        <td className="font-mono">{fmtUsd(c.totalLiquidityUsd, 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Source {...d.provenance.comparables} />
              </Card>
            )}

            <p className="text-center text-xs text-zinc-500">
              Report generated {new Date(d.fetchedAt).toLocaleString()} · mode: {d.mode} · Not financial advice.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
