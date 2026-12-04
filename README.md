# Solana Token Due-Diligence Agent

A wallet-aware due-diligence agent for Solana tokens, built for the
**Superteam Long Tail Hackathon — AI Agents track (CoinGecko)**.

Connect Phantom and pick a token from your own holdings (or paste any Solana
token address) and the agent produces a due-diligence memo in under a minute:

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
2. **Wallet connection** — `@solana/wallet-adapter` with the Phantom
   adapter. Once connected, the page reads the wallet's SPL token holdings
   (classic Token + Token-2022 programs) straight from the chain via
   `getParsedTokenAccountsByOwner`, shows them as the default view, and each
   holding has a one-click "Due diligence" button into the report pipeline.
3. **On-chain security marks** — in live mode the server reads the token's
   mint account via public Solana RPC (`src/lib/chain.ts`) and feeds the
   real mint/freeze authority status into the risk engine, so those two
   checks are no longer "unknown". Fixture mode keeps its snapshot values.

## Project layout

```
src/lib/types.ts      Dossier types — every section carries provenance
src/lib/coingecko.ts  Data layer (live API ⇄ fixture switch)
src/lib/chain.ts      Server-side mint/freeze authority lookup via Solana RPC
src/lib/holdings.ts   Client-side wallet holdings reader (token accounts)
src/lib/fixture.ts    JUP real-data snapshot (2026-12-03)
src/lib/risk.ts       Deterministic risk engine + memo builder
src/components/       Wallet-adapter provider stack (Phantom)
src/app/api/report/   Route handler: address → dossier + risk + memo (key stays server-side)
src/app/page.tsx      Report UI (holdings-first when a wallet is connected)
scripts/smoke.mjs     Phase-2 smoke test against the public RPC (no key)
```

## Status / roadmap

Phase 1: project skeleton, switchable data layer, risk engine, report page,
fixture pipeline — `npm run build` green.
Phase 2 (this commit): wallet-adapter (Phantom) + holdings-first report
page, on-chain mint/freeze authority in live mode — build + lint green,
smoke-tested against the public RPC (`node scripts/smoke.mjs`).
Phase 3: LLM narration layer, live comparables, deployment, demo video.

Not financial advice.
