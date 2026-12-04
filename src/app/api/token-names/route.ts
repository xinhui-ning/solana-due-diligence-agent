import { NextRequest, NextResponse } from "next/server";
import { lookupTokenNames } from "@/lib/tokenList";

// POST { mints: string[] } → { names: Record<mint, { name, symbol, source }> }
// Names come from CoinGecko's public Solana token list (cached server-side
// in lib/tokenList.ts) with a built-in majors table as fallback. No API key
// is involved. Mints that resolve nowhere are absent from the response —
// the UI then shows the truncated mint address instead of a guessed name.

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_MINTS = 100;

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const mints = (body as { mints?: unknown })?.mints;
  if (!Array.isArray(mints)) {
    return NextResponse.json({ error: "Body must be { mints: string[] }" }, { status: 400 });
  }
  const clean = [...new Set(mints.filter((m): m is string => typeof m === "string" && BASE58.test(m)))].slice(
    0,
    MAX_MINTS,
  );
  const names = await lookupTokenNames(clean);
  return NextResponse.json({ names });
}
