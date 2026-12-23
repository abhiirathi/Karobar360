import { queryOf, storeGate, viewerOrg } from "@/lib/server/marketgate";
import { publicUrl } from "@/lib/market/site";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Clock, Globe, MapPin } from "lucide-react";
import { loadYard } from "@/lib/server/market";
import Link from "next/link";
import { brief } from "@/lib/market/project";
import { at, materialLabel } from "@/lib/market/stones";
import { nf } from "@/lib/market/calc";
import { readFilters } from "@/lib/market/filters";
import { SITE_URL } from "@/lib/site";
import Explore from "@/components/market/Explore";
import YardActions from "@/components/market/YardActions";
import Rack, { type RackStone } from "@/components/market/Rack";
import { Checked } from "@/components/market/live";
import FreeCount from "@/components/market/store/FreeCount";
import Follow from "@/components/market/store/Follow";
import Moves from "@/components/market/store/Moves";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ yard: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const get = cache(async (slug: string) => loadYard(slug, await viewerOrg()));

export async function generateMetadata({ params, searchParams }: P): Promise<Metadata> {
  const { yard } = await params;
  await storeGate(yard, `/${queryOf(await searchParams)}`);
  const r = await get(yard);
  if (!r) return { title: "Company not found", robots: { index: false } };
  const y = r.yard, d = `${y.name}${y.city ? `, ${y.city}` : ""}: ${y.lots} slab lots and ${y.blocks} blocks in stock now. ${y.tagline}`.trim(), img = y.cover ? (y.cover.startsWith("/api/") ? `${y.cover}?w=1280` : y.cover) : "/market/share.jpg";
  return { title: { absolute: `${y.name}${y.city ? `, ${y.city}` : ""}` }, description: d, alternates: { canonical: publicUrl(y.slug) }, robots: { index: !y.sample && r.on }, openGraph: { type: "website", siteName: y.name, url: publicUrl(y.slug), title: y.name, description: d, images: [img] }, twitter: { card: "summary_large_image", title: y.name, description: d, images: [img] } };
}

export default async function Company({ params, searchParams }: P) {
  const { yard } = await params;
  await storeGate(yard, `/${queryOf(await searchParams)}`);
  const r = await get(yard);
  if (!r) notFound();
  const y = r.yard, list = r.list.map(brief), p = await searchParams;
  const ld = y.sample || !r.on ? null : { "@context": "https://schema.org", "@type": "LocalBusiness", name: y.name, url: publicUrl(y.slug), ...(y.phone ? { telephone: y.phone } : {}), ...(y.address ? { address: { "@type": "PostalAddress", streetAddress: y.address, addressLocality: y.city, addressCountry: "IN" } } : {}), ...(y.logo ? { logo: `${SITE_URL}${y.logo}` } : {}), description: y.about || y.tagline };
  // The rack at the top stands this company's own stones, one slab of each, in its own photos.
  const kinds = new Map<string, RackStone & { best: number }>();
  for (const x of list) {
    if (x.kind !== "slab") continue;
    const k = kinds.get(x.name) ?? { key: `${x.tex}|${x.name}`, name: x.name, lots: 0, sqft: 0, href: "", pick: { q: x.name }, best: -1 };
    k.lots++; k.sqft += Math.max(0, x.sqft);
    if (x.photos.length && x.sqft > k.best) { k.img = x.photos[0]; k.best = x.sqft; }
    kinds.set(x.name, k);
  }
  const top = [...kinds.values()].sort((a, b) => b.sqft - a.sqft).slice(0, 13), rack = top.flatMap((x, i) => (i % 2 ? [] : [x])).reverse().concat(top.filter((_, i) => i % 2)).map(({ best: _b, ...x }) => x);
  const line = y.tagline || `${[...new Set(list.map((x) => materialLabel(x.material)))].slice(0, 3).map((t, i) => (i ? t.toLowerCase() : t)).join(", ").replace(/, ([^,]*)$/, " and $1") || "Natural stone"}${y.city ? ` in ${y.city}` : ""}`;
  return (
    <>
      {ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />}
      {y.cover && <div className="slabpic !rounded-none h-[34vw] max-h-[420px] min-h-48"><img src={at(y.cover, 1920)} alt={`${y.name}, yard`} fetchPriority="high" /></div>}
      <div className="mk-wrap pt-8 sm:pt-11">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_25rem] lg:items-end lg:gap-10">
          <div>
            <h1 className="cond enter max-w-[18ch] text-[3rem] sm:text-[4.8rem] 2xl:text-[5.6rem]" translate="no">{y.name}</h1>
            <p className="enter mt-4 max-w-[52ch] text-[1.15rem] text-ink-2" style={{ ["--d" as string]: "70ms" }}>{line}</p>
            {y.sample && <p className="mt-4 max-w-[60ch] rounded-xl bg-accent-soft px-4 py-3">This is a sample page, not a seller. It shows what your own page can look like and how live stock works.</p>}
            <div className="enter mt-6" style={{ ["--d" as string]: "130ms" }}><YardActions y={y} /></div>
          </div>
          <div className="mk-marble enter flex min-h-48 flex-col rounded-[18px] p-5 sm:p-6" style={{ ["--d" as string]: "190ms" }}>
            <p className="mb-3 text-white/85">Free to buy now</p>
            <FreeCount start={y} />
            <div className="mt-auto pt-5"><Moves listings={list} /><Checked className="mt-2 text-[0.84rem] text-white/70" /></div>
          </div>
        </div>
      </div>
      {rack.length > 2 && <div className="mt-8 overflow-hidden"><Rack stones={rack} /></div>}

      <div className="mk-wrap">
        <section id="stock" className="scroll-mt-20 pt-14 sm:pt-16"><h2 className="cond text-[2.3rem] sm:text-[3rem]">In the yard today</h2>
          {list.length ? <div className="mt-6"><Explore listings={list} start={{ ...readFilters(p), company: y.slug }} fixedCompany /></div>
            : <><Empty slug={y.slug} own={!!r.own} unit={r.own?.unit ?? 0} hidden={(r.own?.hidden ?? 0) > 0} /><Follow listings={list} yard={y.slug} /></>}
        </section>

        <section id="about" className="mt-20 scroll-mt-20 grid gap-10 border-t border-surface-3 pt-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
          <div>
            <h2 className="cond text-[2.3rem] sm:text-[3rem]">{y.since ? `In stone since ${y.since}` : "Visit or call"}</h2>
            {y.about && <p className="mt-5 max-w-[64ch] whitespace-pre-line text-[1.05rem] leading-relaxed text-ink-2">{y.about}</p>}
            {y.works.length > 0 && <div className="mt-7"><h3 className="font-semibold">Stones we deal in</h3><p className="mt-1.5 text-ink-2">{y.works.join(", ")}</p></div>}
            {y.services.length > 0 && <div className="mt-6"><h3 className="font-semibold">What we do</h3><ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-2 marker:text-accent">{y.services.map((s) => <li key={s}>{s}</li>)}</ul></div>}
          </div>
          <dl className="mk-panel grid content-start gap-y-5 self-start p-6 text-[1rem]">
            {(y.address || y.city) && <div><dt className="text-[0.88rem] text-ink-3">Yard</dt><dd className="mt-0.5 flex items-start gap-2"><MapPin size={17} className="mt-1 shrink-0 text-accent" aria-hidden /><span>{[y.address, y.address.toLowerCase().includes(y.city.toLowerCase()) ? "" : y.city].filter(Boolean).join(", ")}{!y.sample && <> <a className="mk-link whitespace-nowrap font-medium text-accent" target="_blank" rel="noreferrer" href={y.map || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([y.name, y.address, y.city].filter(Boolean).join(", "))}`}>Get directions</a></>}</span></dd></div>}
            {y.hours && <div><dt className="text-[0.88rem] text-ink-3">Open</dt><dd className="mt-0.5 flex items-center gap-2"><Clock size={16} className="shrink-0 text-accent" aria-hidden />{y.hours}</dd></div>}
            {(y.website || y.instagram) && <div><dt className="text-[0.88rem] text-ink-3">Online</dt><dd className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1"><Globe size={16} className="shrink-0 text-accent" aria-hidden />{y.website && <a className="mk-link font-medium" rel="noreferrer nofollow" target="_blank" href={y.website}>{new URL(y.website).hostname.replace(/^www\./, "")}</a>}{y.instagram && <a className="mk-link font-medium" rel="noreferrer nofollow" target="_blank" href={`https://instagram.com/${y.instagram}`}>Instagram</a>}</dd></div>}
            {r.own && !y.phone && <p className="text-ink-2">Buyers have no number to call yet. Add your phone, WhatsApp and hours under <Link className="mk-link font-medium text-accent" href={`/marketplace/manage${r.firm ? `?firm=${r.firm}` : ""}`}>Edit page</Link>.</p>}
          </dl>
        </section>
        {y.photos.length > 0 && <section className="pt-20"><h2 className="cond text-[2.3rem] sm:text-[3rem]">Yard and work</h2><div className="mt-7 columns-2 gap-3 lg:columns-3 [&>*]:mb-3">{y.photos.map((s, i) => <img key={s} src={at(s, 720)} alt={`${y.name}, photo ${i + 1}`} loading="lazy" className="w-full rounded-[3px]" />)}</div></section>}
      </div>
    </>
  );
}

function Empty({ own, unit, hidden }: { slug: string; own: boolean; unit: number; hidden: boolean }) {
  if (!own) return <p className="mk-panel mt-6 p-7 text-ink-2">Nothing is listed today. New stock shows here by itself; send an enquiry and they will tell you what is coming.</p>;
  return (
    <div className="mk-panel mt-6 p-7">
      <h3 className="text-[1.25rem] font-semibold tracking-tight">{unit > 0 ? "Your slabs are still at the unit" : hidden ? "Your stock is hidden" : "No slabs or blocks in this firm yet"}</h3>
      <p className="mt-2 max-w-[60ch] text-ink-2">{unit > 0 ? `${nf(unit)} sq ft is waiting there. Open the lots in SankhyaOS and send them to distribution: they appear here a few seconds later.` : hidden ? "Everything is switched off under Stock and prices. Switch on what buyers may see." : "Add slabs or blocks in SankhyaOS and they appear here a few seconds later, with their photos."}</p>
      <div className="mt-5 flex flex-wrap gap-2"><a className="btn btn-primary" href="/stone?v=inventory&t=slabs" target="_blank" rel="noopener">Open slab inventory</a><Link className="btn btn-quiet" href="/marketplace/manage?t=stock">Stock and prices</Link></div>
    </div>
  );
}
