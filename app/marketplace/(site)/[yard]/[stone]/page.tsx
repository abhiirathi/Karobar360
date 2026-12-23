import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { marketGate, viewerOrg } from "@/lib/server/marketgate";
import { loadListing, loadMarket, movedTo } from "@/lib/server/market";
import { brief, idOfPath, stonePath } from "@/lib/market/project";
import { publicUrl } from "@/lib/market/site";
import { colourLabel, materialLabel, texUrl } from "@/lib/market/stones";
import { nf } from "@/lib/market/calc";
import Detail from "@/components/market/Detail";
import Card from "@/components/market/Slab";
import Follow from "@/components/market/store/Follow";
import { LiveStock } from "@/components/market/live";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ yard: string; stone: string }> };
const get = cache(async (yard: string, stone: string) => loadListing(yard, idOfPath(stone), await viewerOrg()));

export async function generateMetadata({ params }: P): Promise<Metadata> {
  await marketGate();
  const { yard, stone } = await params, r = await get(yard, stone);
  if (!r) return { title: "Stone not found", robots: { index: false } };
  const { x } = r, what = x.kind === "block" ? "block" : "slabs";
  const d = `${x.name} ${materialLabel(x.material).toLowerCase()} ${what} from ${x.company}${x.city ? `, ${x.city}` : ""}. ${x.sold ? "Sold out." : x.kind === "slab" && x.sqft > 0 ? `${nf(x.sqft)} sq ft in stock.` : "In stock."}`;
  const img = x.photos[0] ? (x.photos[0].startsWith("/api/") ? `${x.photos[0]}?w=1280` : x.photos[0]) : texUrl(x.tex);
  // The company's own site is the page search engines keep.
  return { title: `${x.name} ${what}, ${x.company}`, description: d, alternates: { canonical: publicUrl(x.yard, `/${stonePath(x)}`) }, robots: { index: !x.sample && !x.sold && r.y.on }, openGraph: { title: `${x.name} ${what} at ${x.company}`, description: d, images: [img] } };
}

/** One stone on the marketplace: the same live lot as on the company's own site, with what other companies have beside it. */
export default async function Stone({ params }: P) {
  await marketGate();
  const { yard, stone } = await params, r = await get(yard, stone);
  if (!r) { const now = await movedTo(yard); if (now) redirect(`/marketplace/${now}/${stone}`); notFound(); }
  const { x, y } = r, m = await loadMarket().catch(() => null);
  const near = (m?.listings ?? []).filter((q) => q.kind === x.kind && `${q.yard}/${q.id}` !== `${x.yard}/${x.id}`)
    .map((q) => ({ q, s: (q.name === x.name ? 6 : 0) + (q.colour === x.colour ? 3 : 0) + (q.material === x.material ? 2 : 0) + (q.yard !== x.yard ? 1 : 0) + (q.photos.length ? 1 : 0) - (q.sample && !x.sample ? 4 : 0) }))
    .filter((q) => q.s > 2).sort((a, b) => b.s - a.s).slice(0, 3).map((q) => q.q);
  const all = `/marketplace/${x.kind === "block" ? "blocks" : "stones"}`;
  return (
    <LiveStock>
      <Follow listings={[brief(x)]} yard={y.yard.slug} part />
      <div className="mk-wrap pt-5 sm:pt-7">
        <nav aria-label="You are here" className="mb-5 flex flex-wrap gap-x-2 text-[0.92rem] text-ink-3"><Link className="mk-link hover:text-ink" href={all}>{x.kind === "block" ? "Blocks" : "Slabs"}</Link><span aria-hidden>/</span>{x.kind === "slab" && <><Link className="mk-link hover:text-ink" href={`${all}?colour=${x.colour}`}>{colourLabel(x.colour)}</Link><span aria-hidden>/</span></>}<span className="text-ink-2">{x.name}</span></nav>
        <Detail x={x} yard={y.yard} />
        {near.length > 0 && <section className="pt-24"><h2 className="cond text-[2.3rem] sm:text-[3rem]">Close to this one</h2><div className="mt-8 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">{near.map((q) => <Card key={`${q.yard}/${q.id}`} x={q} />)}</div></section>}
      </div>
    </LiveStock>
  );
}
