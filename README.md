# Solana Token Due-Diligence Agent

A wallet-aware due-diligence agent for Solana tokens, built for the
**Superteam Long Tail Hackathon — AI Agents track (CoinGecko)**.

Paste a Solana token address (or, from phase 2, connect Phantom and pick a
token from your own holdings) and the agent produces a due-diligence memo in
under a minute:

- **Every number is grounded** — each figure is shown with its CoinGecko
  source link and capture timestamp. Data by CoinGecko API.
- **The risk score is deterministic** — a rule engine (`src/lib/risk.ts`)
  scores mint/freeze authority, holder concentration, liquidity depth, pool
  concentration, dilution and volatility. Every red flag lists the exact
  value that triggered it and the threshold it crossed, so anyone can
  re-derive the score by hand. A language model never invents or alters a
  number; in phase 2 it only narrates the engine's output.

## Run it

```bash
npm install
cp .env.example .env.local   # see below — the key is optional
npm run dev                  # http://localhost:3000
npm run build && npm start   # production
```

Try the prefilled sample address (Jupiter / JUP):
`JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`

## Configuration — live API vs fixture

The data layer (`src/lib/coingecko.ts`) is switchable:

| Mode | When | Behaviour |
| --- | --- | --- |
| **Live** | `COINGECKO_API_KEY` set in `.env.local` | Server-side calls to the CoinGecko Pro API (Analyst plan). The key never reaches the browser — the UI talks to `/api/report`. |
| **Fixture** | key empty | Serves a bundled **real-data snapshot** of JUP dated 2026-12-03 (public CoinGecko figures; holder/authority data via NAVI/GoPlus), clearly banner-labelled "Fixture mode". Only the JUP address is covered in this mode — any other address returns an explicit error instead of fabricated data. |

## How CoinGecko API is used

All through the Onchain API with `network=solana` (`src/lib/coingecko.ts`):

- **Token Info** — `GET /onchain/networks/solana/tokens/{address}`: identity,
  price, market cap, FDV, volume, supply.
- **Onchain token price** — `GET /onchain/simple/networks/solana/token_price/{addresses}`.
- **Pools** — `GET /onchain/networks/solana/tokens/{address}/pools`: liquidity
  depth, pool count, top pools.
- **Price history** — `GET /coins/{id}/market_chart`: 30 days of daily closes.
- **Top holders** — best-effort holders endpoint; when the plan does not
  provide it, fields stay `null` and the risk engine reports them as
  *unknown* rather than guessing.

## How Solana is used

Two layers, as the track requires:

1. **Solana on-chain data drives the product** — every analysed token, pool
   and holder figure is Solana on-chain data served by CoinGecko
   (`network=solana`).
2. **Wallet connection** — the page connects to Phantom (phase 1: injected
   provider preview). Phase 2 wires `@solana/wallet-adapter`, reads the
   connected wallet's SPL token holdings, and lets the user run diligence on
   each held token in one click.

## Project layout

```
src/lib/types.ts      Dossier types — every section carries provenance
src/lib/coingecko.ts  Data layer (live API ⇄ fixture switch)
src/lib/fixture.ts    JUP real-data snapshot (2026-12-03)
src/lib/risk.ts       Deterministic risk engine + memo builder
src/app/api/report/   Route handler: address → dossier + risk + memo (key stays server-side)
src/app/page.tsx      Report UI
```

## Status / roadmap

Phase 1 (this commit): project skeleton, switchable data layer, risk engine,
report page, fixture pipeline — `npm run build` green.
Phase 2: wallet-adapter + holdings, LLM narration layer, live comparables,
deployment, demo video.

Not financial advice.
