import { MARKET_PUBLIC } from "@/lib/market/open";
import { marketClosed, viewerOrg } from "@/lib/server/marketgate";
import { loadMarket, loadYard } from "@/lib/server/market";
import { liveOf } from "@/lib/market/project";

export const dynamic = "force-dynamic";

/**
 * What is free right now, for pages that are open: { "yard/id": [sq ft, slabs, rate] }. Pages ask every few seconds.
 * The CDN answers repeats for 3 seconds, so a thousand open pages cost the database the same as one. A company looking at its own
 * page asks with &own=1, a different address, so it never gets the public answer.
 */
export async function GET(req: Request) {
  const closed = await marketClosed();
  if (closed) return closed;
  const slug = new URL(req.url).searchParams.get("yard");
  try {
    // `wait`: companies whose stock could not be read this time. Pages keep the figures they have for them.
    const y = slug ? await loadYard(slug, await viewerOrg()) : null;
    // The company's own look at its page: never kept by the CDN, and with its stock in the dashboard beside it.
    if (y?.own) return Response.json({ at: Date.now(), items: liveOf(y.list), own: y.own, on: y.on }, { headers: { "Cache-Control": "private, no-store" } });
    const m = slug ? { listings: y?.list ?? [], failed: [] } : await loadMarket();
    return Response.json({ at: Date.now(), items: liveOf(m.listings), wait: m.failed }, { headers: { "Cache-Control": MARKET_PUBLIC ? "public, max-age=0, s-maxage=3, stale-while-revalidate=5" : "private, no-store" } });
  } catch (e) {
    console.error("market live", slug ?? "", e instanceof Error ? e.message : e);
    return Response.json({ error: "busy" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
