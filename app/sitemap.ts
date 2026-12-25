import { MARKET_PUBLIC } from "@/lib/market/open";
import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { loadMarket } from "@/lib/server/market";
import { stonePath } from "@/lib/market/project";

export const dynamic = "force-dynamic";

// The website's own pages, then the marketplace: its pages, and stone in stock today. Companies are not in it: the marketplace does not name them. Sample stock stays out.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = ["", "/pricing", "/contact", ...(MARKET_PUBLIC ? ["/marketplace", "/marketplace/stones", "/marketplace/companies", "/marketplace/requirement", "/marketplace/sell"] : [])].map((p) => ({ url: `${SITE_URL}${p}`, changeFrequency: p.startsWith("/marketplace") ? "daily" as const : "weekly" as const, priority: p === "" ? 1 : 0.7 }));
  const m = MARKET_PUBLIC ? await loadMarket().catch(() => null) : null;
  return [...pages,
    ...(m?.listings ?? []).filter((x) => !x.sample).slice(0, 5000).map((x) => ({ url: `${SITE_URL}/marketplace/${x.yard}/${stonePath(x)}`, changeFrequency: "daily" as const, priority: 0.5 }))];
}
