import { MARKET_PUBLIC } from "@/lib/market/open";
import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { loadMarket } from "@/lib/server/market";
import { stonePath } from "@/lib/market/project";
import { publicUrl } from "@/lib/market/site";

export const dynamic = "force-dynamic";

// The website's own pages, then the marketplace: its pages, every company, and stone in stock today. Sample stock stays out.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = ["", "/pricing", "/contact", ...(MARKET_PUBLIC ? ["/marketplace", "/marketplace/stones", "/marketplace/companies", "/marketplace/requirement", "/marketplace/sell"] : [])].map((p) => ({ url: `${SITE_URL}${p}`, changeFrequency: p.startsWith("/marketplace") ? "daily" as const : "weekly" as const, priority: p === "" ? 1 : 0.7 }));
  const m = MARKET_PUBLIC ? await loadMarket().catch(() => null) : null;
  return [...pages,
    ...(m?.yards ?? []).filter((y) => !y.sample).map((y) => ({ url: publicUrl(y.slug), changeFrequency: "daily" as const, priority: 0.6 })),
    ...(m?.listings ?? []).filter((x) => !x.sample).slice(0, 5000).map((x) => ({ url: publicUrl(x.yard, `/${stonePath(x)}`), changeFrequency: "daily" as const, priority: 0.5 }))];
}
