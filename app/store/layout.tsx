import type { Metadata } from "next";
import { SavedProvider } from "@/components/market/saved";
import "../marketplace/market.css";

// Kept out of search engines: the marketplace does not name suppliers, and searching a lot number must not lead to this site.
export const metadata: Metadata = { robots: { index: false, follow: false }, manifest: null };

/** A company's own site, at <its address>.sankhyaos.co.in (next.config.ts sends it here). */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="site mk min-h-screen"><SavedProvider>{children}</SavedProvider></div>;
}
