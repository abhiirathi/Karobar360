import { loadMarket, loadYard } from "@/lib/server/market";
import { liveOf } from "@/lib/market/project";

export const dynamic = "force-dynamic";

/**
 * What is free right now, for pages that are open: { "yard/id": [sq ft, slabs, rate] }. Pages ask every few seconds.
 * The CDN answers repeats for 3 seconds, so a thousand open pages cost the database the same as one.
 */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("yard");
  try {
    // `wait`: companies whose stock could not be read this time. Pages keep the figures they have for them.
    const m = slug ? { listings: (await loadYard(slug))?.list ?? [], failed: [] } : await loadMarket();
    return Response.json({ at: Date.now(), items: liveOf(m.listings), wait: m.failed }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=3, stale-while-revalidate=5" } });
  } catch (e) {
    console.error("market live", slug ?? "", e instanceof Error ? e.message : e);
    return Response.json({ error: "busy" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
