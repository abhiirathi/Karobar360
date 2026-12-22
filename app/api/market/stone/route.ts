import { loadListing } from "@/lib/server/market";

export const dynamic = "force-dynamic";

/** The slabs of one lot that are free now, for a page that is open while something sells. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const r = await loadListing(q.get("yard") ?? "", q.get("id") ?? "").catch(() => null);
  return Response.json(r ? { items: r.x.items, sold: r.x.sold } : { items: [], sold: true }, { headers: { "Cache-Control": "no-store" } });
}
