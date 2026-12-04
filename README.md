# Solana Token Due-Diligence Agent

A wallet-aware due-diligence agent for Solana tokens, built for the
**Superteam Long Tail Hackathon — AI Agents track (CoinGecko)**.

**Live demo:** https://solana-due-diligence-agent.vercel.app — try the
prefilled JUP report, or open a shareable report directly:
https://solana-due-diligence-agent.vercel.app/?address=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN

Connect Phantom and pick a token from your own holdings (or paste any Solana
token address) and the agent produces a due-diligence memo in under a minute:

- **Every number is grounded** — each figure is shown with its CoinGecko
  source link and capture timestamp. Data by CoinGecko API.
- **The risk score is deterministic** — a rule engine (`src/lib/risk.ts`)
  scores mint/freeze authority, holder concentration, liquidity depth, pool
  concentration, dilution and volatility. Every red flag lists the exact
  value that triggered it and the threshold it crossed, so anyone can
  re-derive the score by hand. The memo text is generated deterministically
  from those same sourced figures — no language model invents or alters a
  number anywhere in the pipeline.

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
- **Coin detail & categories** — `GET /coins/{id}`: category names (also
  shown in the report's identity section) and the description fallback.
- **Live comparables** — `GET /coins/categories` maps the token's first
  category to its id, then `GET /coins/markets?category={id}` takes the
  top coins by market cap in that category (Solana Ecosystem when the
  token has no mappable category); each comparable's Solana mint is
  resolved via its own `/coins/{id}` platform data. Holder/liquidity
  figures are not available for comparables, so those cells stay *unknown*
  — fixture numbers are never mixed into a live dossier.
- **Solana token list (no key)** — holdings are shown as "SYMBOL — Name"
  using CoinGecko's public Solana token list
  (`https://tokens.coingecko.com/solana/all.json`, ~7,000 tokens), fetched
  and cached server-side (`src/lib/tokenList.ts`) and served through
  `POST /api/token-names`. A small built-in table for majors
  (`src/lib/tokenNames.ts`) is the fallback; a mint that resolves nowhere
  keeps its truncated address — names are never invented.

## How Solana is used

Two layers, as the track requires:

1. **Solana on-chain data drives the product** — every analysed token, pool
   and holder figure is Solana on-chain data served by CoinGecko
   (`network=solana`).
2. **Wallet connection** — `@solana/wallet-adapter` with the Phantom
   adapter. Once connected, the page reads the wallet's SPL token holdings
   (classic Token + Token-2022 programs) straight from the chain via
   `getParsedTokenAccountsByOwner`, shows them as the default view (with
   token names resolved as described above), and each holding has a
   one-click "Due diligence" button into the report pipeline. Reports are
   also shareable as `/?address={mint}` links, which auto-run on load.
3. **On-chain security marks** — in live mode the server reads the token's
   mint account via public Solana RPC (`src/lib/chain.ts`) and feeds the
   real mint/freeze authority status into the risk engine, so those two
   checks are no longer "unknown". Fixture mode keeps its snapshot values.

## Screenshots

Taken against the production build running locally in fixture mode
(JUP snapshot, 2026-12-04):

![Home — paste an address or connect Phantom](docs/screenshots/01-home.png)

![Full JUP due-diligence report](docs/screenshots/02-jup-report.png)

![Report top — risk score and red flags](docs/screenshots/03-jup-report-top.png)

## Deployment (Vercel)

The repo is ready to import into Vercel as-is — no `vercel.json` needed:

1. **Import** this repository in Vercel (framework preset: **Next.js**,
   auto-detected; root directory: repo root).
2. **Build settings**: defaults — build command `next build`, install
   command `npm install`, output handled by the preset. Nothing to change.
3. **Environment variables** (Project → Settings → Environment Variables):

   | Variable | Required | Notes |
   | --- | --- | --- |
   | `COINGECKO_API_KEY` | For live data | Server-only, never exposed to the browser. Without it the app runs in fixture mode (JUP snapshot only). |
   | `SOLANA_RPC_URL` | No | Server-side RPC for mint/freeze lookups; defaults to the public mainnet-beta RPC. |
   | `NEXT_PUBLIC_SOLANA_RPC_URL` | No | Browser RPC for wallet holdings; same default. |

4. Deploy. After the Analyst key is added, redeploy (or wait for the next
   deployment) so the server picks it up — no code changes needed.

## Project layout

```
src/lib/types.ts      Dossier types — every section carries provenance
src/lib/coingecko.ts  Data layer (live API ⇄ fixture switch, live comparables)
src/lib/chain.ts      Server-side mint/freeze authority lookup via Solana RPC
src/lib/holdings.ts   Client-side wallet holdings reader + name resolution
src/lib/tokenList.ts  Server-side CoinGecko Solana token list (cached)
src/lib/tokenNames.ts Built-in majors table + name types (fallback)
src/lib/fixture.ts    JUP real-data snapshot (2026-12-03)
src/lib/risk.ts       Deterministic risk engine + memo builder
src/components/       Wallet-adapter provider stack (Phantom)
src/app/api/report/   Route handler: address → dossier + risk + memo (key stays server-side)
src/app/api/token-names/  Route handler: mints → names (CoinGecko token list)
src/app/page.tsx      Report UI (holdings-first when a wallet is connected)
scripts/smoke.mjs     Phase-2 smoke test against the public RPC (no key)
docs/screenshots/     Product screenshots used above
```

## Status / roadmap

Phase 1: project skeleton, switchable data layer, risk engine, report page,
fixture pipeline — `npm run build` green.
Phase 2: wallet-adapter (Phantom) + holdings-first report page, on-chain
mint/freeze authority in live mode — build + lint green, smoke-tested
against the public RPC (`node scripts/smoke.mjs`).
Phase 3 (this commit): holdings token names (CoinGecko Solana token list +
built-in fallback), live category comparables, shareable `?address=`
report links, product screenshots, Vercel deployment prep — build + lint
green, token-names route smoke-tested against the real CoinGecko list.

Phase 4: end-to-end test with the real Analyst API key passed (JUP and
WIF live reports verified, including live category comparables; three
live-only bugs found and fixed), and the app is deployed on Vercel under
the owner's account (live demo link above).

The ≤3-minute demo video is done (1:58, English voiceover, recorded
against the live deployment above).

Still to do: the Superteam submission itself. An LLM narration layer
remains optional future work — the memo is deterministic by design, and
any future narration may only rephrase the engine's sourced figures.

Not financial advice.
