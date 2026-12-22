import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import { marketGate, viewerOrg } from "@/lib/server/marketgate";
import { firmList, loadYard } from "@/lib/server/market";
import { MARKET_PUBLIC } from "@/lib/market/open";
import { level, permsOf } from "@/lib/stone/perm";
import { LiveStock } from "@/components/market/live";
import OwnerBar from "@/components/market/store/OwnerBar";
import StoreHead from "@/components/market/store/StoreHead";

export const dynamic = "force-dynamic";

/** A company's own site inside the marketplace: its name on top, only its stock in it, live. */
export default async function Store({ children, params }: { children: React.ReactNode; params: Promise<{ yard: string }> }) {
  await marketGate();
  const r = await loadYard((await params).yard, await viewerOrg());
  if (!r) notFound();
  const u = r.own ? await currentUser() : null;
  return (
    <LiveStock yard={r.yard.slug} own={!!r.own}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-accent-ink">Skip to the stones</a>
      {r.own && u && <OwnerBar key={r.firm} start={r.own} on={r.on} firm={r.firm} firms={await firmList(r.org, permsOf(u.me).firms)} slug={r.yard.slug} can={level(permsOf(u.me), "settings") === "edit"} preview={!MARKET_PUBLIC} />}
      <StoreHead y={r.yard} />
      <main id="main" className="min-h-[80vh] pb-24 lg:pb-0">{children}
        <footer className="mk-wrap pb-10 pt-20 text-[0.86rem] text-ink-3"><div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-3 border-t border-surface-3 pt-6"><p className="max-w-[80ch]">You deal with {r.yard.name} directly; SankhyaOS takes no part in the sale. Stock and prices can change before you book, so confirm size, shade and price first. Room views and stones marked as drawings were made for this site.</p><Link href="/marketplace" className="mk-link font-medium text-ink-2">All yards on SankhyaOS Marketplace</Link></div></footer>
      </main>
    </LiveStock>
  );
}
