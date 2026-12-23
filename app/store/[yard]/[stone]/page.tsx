import { hostOf, storeGate, viewerOrg } from "@/lib/server/marketgate";
import { companyOfHost, publicUrl } from "@/lib/market/site";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { loadListing } from "@/lib/server/market";
import { brief, idOfPath, stonePath } from "@/lib/market/project";
import { materialLabel, texUrl } from "@/lib/market/stones";
import { nf } from "@/lib/market/calc";
import { SITE_URL } from "@/lib/site";
import Detail from "@/components/market/Detail";
import Card from "@/components/market/Slab";
import Follow from "@/components/market/store/Follow";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ yard: string; stone: string }> };
const get = cache(async (yard: string, stone: string) => loadListing(yard, idOfPath(stone), await viewerOrg()));

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { yard, stone } = await params;
  await storeGate(yard, `/${stone}`);
  const r = await get(yard, stone);
  if (!r) return { title: "Stone not found", robots: { index: false } };
  const { x } = r, what = x.kind === "block" ? "block" : "slabs";
  const d = `${x.name} ${materialLabel(x.material).toLowerCase()} ${what} at ${x.company}${x.city ? `, ${x.city}` : ""}. ${x.sold ? "Sold out." : x.kind === "slab" && x.sqft > 0 ? `${nf(x.sqft)} sq ft in stock${x.thicknessMm ? `, ${x.thicknessMm} mm` : ""}${x.finish ? ` ${x.finish.toLowerCase()}` : ""}.` : "In stock."} Pick your slabs and ask for a price.`;
  const img = x.photos[0] ? (x.photos[0].startsWith("/api/") ? `${x.photos[0]}?w=1280` : x.photos[0]) : texUrl(x.tex);
  return { title: `${x.name} ${what}`, description: d, alternates: { canonical: publicUrl(x.yard, `/${stonePath(x)}`) }, robots: { index: !x.sample && !x.sold && r.y.on }, openGraph: { title: `${x.name} ${what} at ${x.company}`, description: d, images: [img] }, twitter: { card: "summary_large_image", images: [img] } };
}

export default async function Stone({ params }: P) {
  const { yard, stone } = await params;
  await storeGate(yard, `/${stone}`);
  const r = await get(yard, stone);
  if (!r) notFound();
  const { x, y } = r, home = companyOfHost(await hostOf()) ? "" : `/store/${y.yard.slug}`;
  // More from the same yard: the same stone first, then the same colour.
  const near = y.list.filter((q) => q.id !== x.id && q.kind === x.kind).map((q) => ({ q, s: (q.name === x.name ? 5 : 0) + (q.colour === x.colour ? 3 : 0) + (q.material === x.material ? 2 : 0) + (q.photos.length ? 1 : 0) })).sort((a, b) => b.s - a.s).slice(0, 3).map((q) => brief(q.q));
  const ld = x.sample || x.sold || !y.on ? null : {
    "@context": "https://schema.org", "@type": "Product", name: `${x.name} ${x.kind === "block" ? "block" : "slabs"}`, sku: x.code, material: materialLabel(x.material), category: "Natural stone",
    ...(x.photos.length ? { image: x.photos.slice(0, 4).map((p) => `${SITE_URL}${p}`) } : {}), brand: { "@type": "Organization", name: x.company },
    ...(x.rate > 0 ? { offers: { "@type": "Offer", priceCurrency: "INR", price: x.rate, availability: "https://schema.org/InStock", url: publicUrl(x.yard, `/${stonePath(x)}`), seller: { "@type": "Organization", name: x.company } } } : {}),
  };
  return (
    <>
      <Follow listings={[brief(x)]} yard={y.yard.slug} part />
      {ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />}
      <div className="mk-wrap pt-3 sm:pt-5">
        <nav aria-label="You are here" className="mb-5 flex flex-wrap gap-x-2 text-[0.92rem] text-ink-3"><Link className="mk-link hover:text-ink" href={home || "/"}>{y.yard.name}</Link><span aria-hidden>/</span><Link className="mk-link hover:text-ink" href={`${home || "/"}?kind=${x.kind}#stock`}>{x.kind === "block" ? "Blocks" : "Slabs"}</Link><span aria-hidden>/</span><span className="text-ink-2">{x.name}</span></nav>
        <Detail x={x} yard={y.yard} />
        {near.length > 0 && <section className="pt-24"><h2 className="cond text-[2.3rem] sm:text-[3rem]">More from our yard</h2><div className="mt-8 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">{near.map((q) => <Card key={`${q.yard}/${q.id}`} x={q} />)}</div></section>}
      </div>
    </>
  );
}
