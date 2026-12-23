import { currentUser } from "@/lib/server/auth";
import { canSeeMarket, wayTo } from "@/lib/server/marketgate";
import { SAMPLE_SLUG, ensureSlug } from "@/lib/server/market";
import { isDemo } from "@/lib/demo";

export const dynamic = "force-dynamic";

/** The dashboard's Marketplace button: straight to the site of the firm it was pressed in, which gets its address here the first time. */
export async function GET(req: Request) {
  const to = (path: string) => new Response(null, { status: 307, headers: { Location: path, "Cache-Control": "no-store" } });
  const u = await currentUser();
  if (!u) return to("/stone");
  if (!(await canSeeMarket())) return to("/stone");
  if (isDemo(u.me)) return to(await wayTo(SAMPLE_SLUG));
  try {
    const { slug } = await ensureSlug(u.me.orgId, new URL(req.url).searchParams.get("firm"));
    return to(await wayTo(slug));
  } catch (e) {
    console.error("market open", e);
    return to("/marketplace/manage");
  }
}
