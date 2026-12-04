// Phase-2 smoke test (run: node scripts/smoke.mjs)
//
// Verifies, against the real public Solana RPC and with no API key:
//  1. Mint/freeze authority lookup (same parsed-account logic as
//     src/lib/chain.ts) — uses the JUP mint.
//  2. Holdings reading (same getParsedTokenAccountsByOwner logic as
//     src/lib/holdings.ts) — uses the Solana incinerator address
//     (1nc1nerator…), the well-known public burn wallet, which holds
//     thousands of SPL token balances sent to it for burning.
//
// Why not discover a holder via getTokenLargestAccounts? The public
// mainnet-beta RPC rate-limits that method specifically (429 "Too many
// requests for a specific RPC call") and free mirrors block it (403), so
// it cannot be part of a reproducible smoke run from here.

import { Connection, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const JUP_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const SMOKE_WALLET = "1nc1nerator11111111111111111111111111111111";

const connection = new Connection(RPC, "confirmed");
console.log("RPC:", RPC);

// --- 1. Mint / freeze authority for JUP -----------------------------------
const mintInfo = await connection.getParsedAccountInfo(new PublicKey(JUP_MINT));
const parsed = mintInfo.value?.data?.parsed;
console.log("\n== JUP mint account ==");
console.log("type:", parsed?.type);
console.log("mintAuthority:", parsed?.info?.mintAuthority ?? null);
console.log("freezeAuthority:", parsed?.info?.freezeAuthority ?? null);
console.log(
  "=> mintAuthorityRevoked:",
  parsed?.info?.mintAuthority == null,
  "| freezeAuthorityRevoked:",
  parsed?.info?.freezeAuthority == null,
);
if (parsed?.type !== "mint") {
  console.error("SMOKE FAIL: JUP account is not a parsed mint");
  process.exit(1);
}

// --- 2. Holdings of a real public wallet ----------------------------------
console.log(`\n== Holdings of ${SMOKE_WALLET} (incinerator) ==`);
const holdings = [];
for (const programId of [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]) {
  const resp = await connection.getParsedTokenAccountsByOwner(
    new PublicKey(SMOKE_WALLET),
    { programId },
  );
  for (const { pubkey, account } of resp.value) {
    const info = account.data.parsed?.info;
    const tokenAmount = info?.tokenAmount;
    if (!info?.mint || !tokenAmount || tokenAmount.uiAmount == null || tokenAmount.uiAmount <= 0)
      continue;
    holdings.push({
      mint: info.mint,
      uiAmount: tokenAmount.uiAmount,
      tokenAccount: pubkey.toString(),
    });
  }
}
holdings.sort((a, b) => b.uiAmount - a.uiAmount);
console.log("non-zero SPL holdings (token + token-2022):", holdings.length);
console.log("sample (largest by uiAmount):");
for (const h of holdings.slice(0, 5)) console.log(`  ${h.mint} = ${h.uiAmount}`);
const jup = holdings.find((h) => h.mint === JUP_MINT);
console.log("JUP holding present:", jup ? JSON.stringify(jup) : "no");
if (holdings.length === 0) {
  console.error("SMOKE FAIL: no holdings returned");
  process.exit(1);
}
console.log("\nSMOKE OK");
