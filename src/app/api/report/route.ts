import { NextRequest, NextResponse } from "next/server";
import { getDossier, hasApiKey } from "@/lib/coingecko";
import { assessRisk, buildMemo } from "@/lib/risk";

// Runs at request time by default under Cache Components: the handler reads
// request properties (search params) and env (API key), which terminates
// any prerendering — live prices are never served from a build-time render.
// (The legacy `export const dynamic = "force-dynamic"` is incompatible with
// Cache Components in Next 16 and is intentionally not used.)

export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address")?.trim();
  if (!address) {
    return NextResponse.json({ error: "Missing ?address= parameter" }, { status: 400 });
  }
  // Basic Solana base58 mint shape check (32–44 chars, base58 alphabet).
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) {
    return NextResponse.json(
      { error: "That does not look like a Solana token address (base58, 32–44 chars)." },
      { status: 400 },
    );
  }
  try {
    const dossier = await getDossier(address);
    const risk = assessRisk(dossier);
    const memo = buildMemo(dossier, risk);
    return NextResponse.json({ dossier, risk, memo, liveMode: hasApiKey() });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
