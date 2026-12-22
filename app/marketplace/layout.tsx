import { marketGate } from "@/lib/server/marketgate";
import { MARKET_PUBLIC } from "@/lib/market/open";
import type { Metadata } from "next";
import Link from "next/link";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import { SavedLink, SavedProvider } from "@/components/market/saved";
import MobileNav from "@/components/market/MobileNav";
import "./market.css";

export const metadata: Metadata = {
  title: { default: "Marble and granite in stock, straight from the companies · SankhyaOS Marketplace", template: "%s · SankhyaOS Marketplace" },
  description: "Marble, granite, onyx and sandstone slabs and blocks in stock with stone companies in Kishangarh and across India. Pick the exact slabs, see them in a room and ask the company for a price.",
  ...(MARKET_PUBLIC ? {} : { robots: { index: false, follow: false } }),
  openGraph: { type: "website", siteName: "SankhyaOS Marketplace", locale: "en_IN", images: [{ url: "/market/share.jpg", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/market/share.jpg"] },
};

const NAV = [["/marketplace/stones", "Stones"], ["/marketplace/companies", "Companies"], ["/marketplace/requirement", "Post a requirement"], ["/marketplace/sell", "Sell your stone"]] as const;

export default async function Layout({ children }: { children: React.ReactNode }) {
  await marketGate();
  return (
    <SavedProvider>
      <div className="site mk flex min-h-screen flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-accent-ink">Skip to the stones</a>
        <header className="mk-wrap relative z-20 flex items-center gap-3 py-4 lg:gap-10">
          <div className="flex items-center gap-2"><Logo href="/" /><Link href="/marketplace" className="focusable rounded-md text-[1.05rem] font-semibold tracking-tight text-accent">Marketplace</Link></div>
          <nav aria-label="Marketplace" className="hidden items-center gap-7 text-[0.98rem] lg:flex">{NAV.map(([h, l]) => <Link key={h} href={h} className="focusable rounded-md text-ink-2 transition-colors hover:text-ink">{l}</Link>)}</nav>
          <div className="ml-auto flex items-center gap-1.5"><span className="max-sm:hidden"><ThemeToggle /></span><SavedLink /><MobileNav items={NAV.map(([h, l]) => [h, l])} /></div>
        </header>
        <main id="main" className="flex-1">{children}</main>
        <footer className="mk-wrap mt-24 border-t border-surface-3 pb-28 pt-9 text-[0.95rem] text-ink-2 lg:pb-10">
          <div className="flex flex-wrap items-start gap-x-14 gap-y-7">
            <div className="max-w-[40ch]"><Logo href="/" /><p className="mt-3">Stock comes from the software each company runs its yard on. You deal with the company directly; SankhyaOS takes no part in the sale.</p></div>
            <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12 gap-y-2.5 sm:ml-auto">{[...NAV, ["/marketplace/saved", "Your shortlist"], ["/", "SankhyaOS software"], ["/contact", "Contact us"]].map(([h, l]) => <Link key={h} href={h} className="mk-link hover:text-ink">{l}</Link>)}</nav>
          </div>
          <p className="mt-8 text-[0.85rem] text-ink-3">Stock and prices can change before you book. Confirm size, shade and price with the company. Room pictures and stones marked as drawings were made for this site.</p>
        </footer>
      </div>
    </SavedProvider>
  );
}
