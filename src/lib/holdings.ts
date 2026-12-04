// ---------------------------------------------------------------------------
// Wallet holdings reader (client-side).
//
// Given a connected wallet, list its SPL token holdings by querying the
// wallet's parsed token accounts on both the classic Token program and
// Token-2022. Zero-balance accounts are dropped. No API key is involved —
// this goes straight to the Solana RPC through the wallet-adapter
// Connection.
// ---------------------------------------------------------------------------

import { Connection, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";

export interface TokenHolding {
  mint: string;
  /** Human-readable balance (raw amount / 10^decimals), as reported by RPC. */
  uiAmount: number;
  decimals: number;
  /** Token account (ATA or otherwise) holding this balance. */
  tokenAccount: string;
  program: "token" | "token-2022";
}

export async function fetchHoldings(
  connection: Connection,
  owner: PublicKey,
): Promise<TokenHolding[]> {
  const programs: { id: PublicKey; label: "token" | "token-2022" }[] = [
    { id: TOKEN_PROGRAM_ID, label: "token" },
    { id: TOKEN_2022_PROGRAM_ID, label: "token-2022" },
  ];
  const out: TokenHolding[] = [];
  for (const { id, label } of programs) {
    const resp = await connection.getParsedTokenAccountsByOwner(owner, {
      programId: id,
    });
    for (const { pubkey, account } of resp.value) {
      const info = account.data.parsed?.info;
      const tokenAmount = info?.tokenAmount;
      if (!info?.mint || !tokenAmount) continue;
      const uiAmount = tokenAmount.uiAmount as number | null;
      if (uiAmount == null || uiAmount <= 0) continue;
      out.push({
        mint: info.mint as string,
        uiAmount,
        decimals: tokenAmount.decimals as number,
        tokenAccount: pubkey.toString(),
        program: label,
      });
    }
  }
  // Largest positions first — those are what a holder most wants checked.
  out.sort((a, b) => b.uiAmount - a.uiAmount);
  return out;
}
