import type { Metadata } from "next";
import { marketGate } from "@/lib/server/marketgate";
import { MARKET_NAME, MARKET_PUBLIC } from "@/lib/market/open";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";
import "@fontsource-variable/hanken-grotesk/wght.css";
import "./market.css";

export const metadata: Metadata = {
  title: { default: `${MARKET_NAME}: marble and granite in stock, straight from the factory`, template: `%s · ${MARKET_NAME}` },
  description: "Marble, granite, onyx and sandstone slabs and blocks in stock at factories in Rajasthan and across India. Pick the exact slabs, see them in a room and deal with the factory directly.",
  ...(MARKET_PUBLIC ? {} : { robots: { index: false, follow: false } }),
  openGraph: { type: "website", siteName: MARKET_NAME, locale: "en_IN", images: [{ url: "/market/share.jpg", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/market/share.jpg"] },
};

/** A site of its own: nothing of the SankhyaOS workspace around it, only the stock behind it. */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await marketGate();
  return <div className="site mk min-h-screen">{children}</div>;
}
