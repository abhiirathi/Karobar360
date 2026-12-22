import { MARKET_PUBLIC } from "@/lib/market/open";
import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    // Public pages only; signed-in screens, shared dashboards and APIs stay out of search.
    rules: { userAgent: "*", allow: ["/", "/pricing", "/contact", ...(MARKET_PUBLIC ? ["/marketplace", "/api/market/img/"] : [])], disallow: ["/api/", "/c/", "/stone"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
