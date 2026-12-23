import type { Metadata } from "next";
import { SavedProvider } from "@/components/market/saved";
import { MARKET_PUBLIC } from "@/lib/market/open";
import "../marketplace/market.css";

export const metadata: Metadata = { ...(MARKET_PUBLIC ? {} : { robots: { index: false, follow: false } }), manifest: null };

/** A company's own site, at <its address>.sankhyaos.co.in (next.config.ts sends it here). */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="site mk min-h-screen"><SavedProvider>{children}</SavedProvider></div>;
}
