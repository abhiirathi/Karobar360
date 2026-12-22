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
    const items = slug ? liveOf((await loadYard(slug))?.list ?? []) : liveOf((await loadMarket()).listings);
    return Response.json({ at: Date.now(), items }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=3, stale-while-revalidate=5" } });
  } catch {
    return Response.json({ error: "busy" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
