import { validSlug } from "@/lib/market/project";
import { MARKET_PUBLIC } from "@/lib/market/open";
import { SAMPLE_SLUG } from "@/lib/server/market";
import { viewer, wayTo } from "@/lib/server/marketgate";
import { cleanPath } from "@/lib/market/site";

export const dynamic = "force-dynamic";

/** The way from the main site to a company's own: someone signed in here gets a pass for that address on the way. */
export async function GET(req: Request) {
  const to = (path: string) => new Response(null, { status: 307, headers: { Location: path, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  const q = new URL(req.url).searchParams, slug = q.get("to") ?? "";
  if (!validSlug(slug) && slug !== SAMPLE_SLUG) return to("/marketplace");
  const v = await viewer();
  if (!MARKET_PUBLIC && !v?.ok) return v ? new Response("Not found", { status: 404 }) : to("/stone");
  return to(await wayTo(slug, cleanPath(q.get("p"))));
}
