import { marketGate } from "@/lib/server/marketgate";
import type { Metadata } from "next";
import Link from "next/link";
import { loadMarket } from "@/lib/server/market";
import { texUrl } from "@/lib/market/stones";
import YardRow from "@/components/market/YardRow";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Yards", description: "Marble, granite and natural stone suppliers with their live stock.", alternates: { canonical: "/marketplace/companies" } };

export default async function Companies() {
  await marketGate();
  const m = await loadMarket();
  const ys = [...m.yards].sort((a, b) => Number(!!a.sample) - Number(!!b.sample) || b.lots + b.blocks - a.lots - a.blocks);
  return (
    <div className="mk-wrap pt-6 sm:pt-10">
      <h1 className="cond text-[2.8rem] sm:text-[4rem]">Yards</h1>
      <p className="mt-3 max-w-[56ch] text-[1.05rem] text-ink-2">What stands in each yard at this moment. Suppliers go by a number here: send an enquiry, and the supplier contacts you.</p>
      <ul className="mk-panel mt-8 divide-y divide-surface-2 px-5 sm:px-7">{ys.map((y) => <YardRow key={y.slug} y={y} pics={m.listings.filter((x) => x.yard === y.slug && x.kind === "slab").slice(0, 3).map((x) => x.photos[0] ?? texUrl(x.tex))} />)}</ul>
      <p className="mt-8 text-[1.02rem] text-ink-2">Run a stone business? <Link href="/marketplace/sell" className="mk-link font-medium text-accent">Put your stock here</Link>.</p>
    </div>
  );
}
