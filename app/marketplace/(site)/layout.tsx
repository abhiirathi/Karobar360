import Link from "next/link";
import Brand from "@/components/market/Brand";
import Header from "@/components/market/Header";
import { SavedProvider } from "@/components/market/saved";
import { MARKET_NAME } from "@/lib/market/open";
import { currentUser } from "@/lib/server/auth";

const LINKS = [["/marketplace/stones", "Explore stones"], ["/marketplace/companies", "Factories"], ["/marketplace/saved", "Saved stones"], ["/marketplace/requirement", "Request a callback"], ["/marketplace/sell", "For factories"], ["/contact", "Help"]] as const;

export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = await currentUser();
  return (
    <SavedProvider>
      <div className="flex min-h-screen flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-accent-ink">Skip to the stones</a>
        <Header company={!!u} />
        <main id="main" className="flex-1">{children}</main>
        <footer className="mt-24 border-t border-surface-3 bg-surface">
          <div className="mk-wrap flex flex-wrap items-center gap-x-10 gap-y-6 pb-28 pt-10 text-[0.95rem] text-ink-2 lg:pb-10">
            <Brand className="text-ink" />
            <nav aria-label="Footer" className="flex flex-wrap gap-x-7 gap-y-2.5">{LINKS.map(([h, l]) => <Link key={h} href={h} className="mk-link focusable rounded-md">{l}</Link>)}</nav>
            <p className="w-full text-[0.86rem] text-ink-3">You deal with the factory directly; {MARKET_NAME} takes no part in the sale. Stock and prices can change before you book, so confirm size, shade and price first. The opening picture, the tiles, the room views and stones marked as drawings were made for this site.</p>
          </div>
        </footer>
      </div>
    </SavedProvider>
  );
}
