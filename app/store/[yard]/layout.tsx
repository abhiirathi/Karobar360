import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { hostOf, storeOpen, viewer } from "@/lib/server/marketgate";
import { companyOfHost, mainOrigin } from "@/lib/market/site";
import { at } from "@/lib/market/stones";
import { firmList, loadYard } from "@/lib/server/market";
import { MARKET_PUBLIC } from "@/lib/market/open";
import { LiveStock } from "@/components/market/live";
import ClosedPage from "@/components/market/store/ClosedPage";
import OwnerBar from "@/components/market/store/OwnerBar";
import StoreHead from "@/components/market/store/StoreHead";
import { WhereProvider } from "@/components/market/where";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ yard: string }> };
/** Its own name in the tab and its own logo beside it, not ours. */
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { yard } = await params;
  if (!(await storeOpen(yard))) return {};
  const y = (await loadYard(yard, (await viewer())?.org))?.yard;
  if (!y) return { title: "Company not found", robots: { index: false } };
  return { title: { default: y.name, template: `%s · ${y.name}` }, applicationName: y.name, appleWebApp: { title: y.name }, openGraph: { siteName: y.name }, ...(y.logo ? { icons: { icon: at(y.logo, 96), apple: at(y.logo, 360) } } : {}) };
}

/** A company's own site: its name on top, only its stock in it, live. */
export default async function Store({ children, params }: { children: React.ReactNode } & P) {
  const { yard } = await params;
  if (!(await storeOpen(yard))) return children;
  const v = await viewer(), r = await loadYard(yard, v?.org);
  if (!r) notFound();
  const host = await hostOf(), main = mainOrigin(host), home = companyOfHost(host) ? "" : `/store/${r.yard.slug}`;
  return (
    <WhereProvider value={{ slug: r.yard.slug, home, main }}><LiveStock yard={r.yard.slug} own={!!r.own}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-accent-ink">Skip to the stones</a>
      {r.own && v && <OwnerBar key={r.firm} start={r.own} on={r.on} listed={r.listed} down={r.state === "down"} firm={r.firm} firms={await firmList(r.org, v.firms ?? undefined)} can={v.edit} preview={!MARKET_PUBLIC} />}
      <ClosedPage state={r.own ? r.state : "open"}>
      <StoreHead y={r.yard} />
      <main id="main" className="min-h-[80vh] pb-24 lg:pb-0">{children}
        <footer className="mk-wrap pb-10 pt-20 text-[0.86rem] text-ink-3"><div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-3 border-t border-surface-3 pt-6"><p className="max-w-[80ch]">Stock and prices can change before you book, so confirm size, shade and price first. Room views and stones marked as drawings were made for this site.</p><p>Live stock by <a href={`${main}/marketplace`} className="mk-link font-medium text-ink-2">SankhyaOS</a></p></div></footer>
      </main>
      </ClosedPage>
    </LiveStock></WhereProvider>
  );
}
