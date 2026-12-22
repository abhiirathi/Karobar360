import { marketGate } from "@/lib/server/marketgate";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Clock, Globe, MapPin } from "lucide-react";
import { loadYard } from "@/lib/server/market";
import { brief } from "@/lib/market/project";
import { at, texUrl } from "@/lib/market/stones";
import { nf } from "@/lib/market/calc";
import { readFilters } from "@/lib/market/filters";
import { SITE_URL } from "@/lib/site";
import Explore from "@/components/market/Explore";
import YardActions from "@/components/market/YardActions";
import { LiveStock } from "@/components/market/live";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ yard: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const get = cache(async (slug: string) => loadYard(slug));

export async function generateMetadata({ params }: P): Promise<Metadata> {
  await marketGate();
  const r = await get((await params).yard);
  if (!r) return { title: "Company not found", robots: { index: false } };
  const y = r.yard, d = `${y.name}${y.city ? `, ${y.city}` : ""}: ${y.lots} slab lots and ${y.blocks} blocks in stock now. ${y.tagline}`.trim(), img = y.cover ? (y.cover.startsWith("/api/") ? `${y.cover}?w=1280` : y.cover) : "/market/share.jpg";
  return { title: `${y.name}${y.city ? `, ${y.city}` : ""}`, description: d, alternates: { canonical: `/marketplace/${y.slug}` }, robots: { index: !y.sample }, openGraph: { title: y.name, description: d, images: [img] } };
}

export default async function Company({ params, searchParams }: P) {
  await marketGate();
  const r = await get((await params).yard);
  if (!r) notFound();
  const y = r.yard, list = r.list.map(brief), p = await searchParams;
  const cover = y.cover || list.find((x) => x.photos.length)?.photos[0] || texUrl(list[0]?.tex ?? "makrana");
  const ld = y.sample ? null : { "@context": "https://schema.org", "@type": "LocalBusiness", name: y.name, url: `${SITE_URL}/marketplace/${y.slug}`, ...(y.phone ? { telephone: y.phone } : {}), ...(y.address ? { address: { "@type": "PostalAddress", streetAddress: y.address, addressLocality: y.city, addressCountry: "IN" } } : {}), ...(y.logo ? { logo: `${SITE_URL}${y.logo}` } : {}), description: y.about || y.tagline };
  return (
    <LiveStock yard={y.slug}>
      {ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />}
      <div className="slabpic !rounded-none h-[38vw] max-h-[460px] min-h-52"><img src={at(cover, 1920)} alt={y.cover ? `${y.name}, yard` : ""} fetchPriority="high" /></div>
      <div className="mk-wrap">
        <div className="relative z-10 -mt-12 flex items-end gap-5 sm:-mt-16">{y.logo ? <img src={at(y.logo, 360)} alt={`${y.name} logo`} className="size-24 rounded-[12px] bg-white object-contain p-1.5 shadow-lg sm:size-32" /> : <span aria-hidden className="cond grid size-24 place-items-center rounded-[12px] bg-surface text-[3.4rem] shadow-lg sm:size-32 sm:text-[4.4rem]">{y.name.slice(0, 1)}</span>}</div>
        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
          <div>
            <h1 className="cond text-[2.9rem] sm:text-[4.4rem]">{y.name}</h1>
            {y.tagline && <p className="mt-3 max-w-[52ch] text-[1.15rem] text-ink-2">{y.tagline}</p>}
            {y.sample && <p className="mt-4 max-w-[60ch] rounded-xl bg-accent-soft px-4 py-3">This is a sample page, not a seller. It shows what your own page can look like and how live stock works.</p>}
            <div className="mt-6"><YardActions y={y} /></div>
          </div>
          <dl className="grid content-start gap-y-4 text-[1rem] lg:pt-3">
            <div><dt className="text-[0.88rem] text-ink-3">In stock now</dt><dd className="num mt-0.5 text-[1.15rem] font-semibold">{[y.lots ? `${y.lots} slab lot${y.lots === 1 ? "" : "s"}` : "", y.sqft ? `${nf(y.sqft)} sq ft` : "", y.blocks ? `${y.blocks} block${y.blocks === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ") || "Nothing listed today"}</dd></div>
            {(y.address || y.city) && <div><dt className="text-[0.88rem] text-ink-3">Yard</dt><dd className="mt-0.5 flex items-start gap-2"><MapPin size={17} className="mt-1 shrink-0 text-accent" aria-hidden /><span>{[y.address, y.address.toLowerCase().includes(y.city.toLowerCase()) ? "" : y.city].filter(Boolean).join(", ")}{!y.sample && <> <a className="mk-link whitespace-nowrap font-medium text-accent" target="_blank" rel="noreferrer" href={y.map || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([y.name, y.address, y.city].filter(Boolean).join(", "))}`}>Get directions</a></>}</span></dd></div>}
            {y.hours && <div><dt className="text-[0.88rem] text-ink-3">Open</dt><dd className="mt-0.5 flex items-center gap-2"><Clock size={16} className="shrink-0 text-accent" aria-hidden />{y.hours}</dd></div>}
            {(y.website || y.instagram) && <div><dt className="text-[0.88rem] text-ink-3">Online</dt><dd className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1"><Globe size={16} className="shrink-0 text-accent" aria-hidden />{y.website && <a className="mk-link font-medium" rel="noreferrer nofollow" target="_blank" href={y.website}>{new URL(y.website).hostname.replace(/^www\./, "")}</a>}{y.instagram && <a className="mk-link font-medium" rel="noreferrer nofollow" target="_blank" href={`https://instagram.com/${y.instagram}`}>Instagram</a>}</dd></div>}
          </dl>
        </div>

        <section className="pt-16 sm:pt-20"><h2 className="cond text-[2.3rem] sm:text-[3rem]">Stock in the yard</h2><div className="mt-6"><Explore listings={list} start={{ ...readFilters(p), company: "" }} fixedCompany /></div></section>

        {(y.about || y.works.length > 0 || y.services.length > 0) && (
          <section className="mt-20 grid gap-10 border-t border-surface-3 pt-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
            <div><h2 className="cond text-[2.3rem] sm:text-[3rem]">{y.since ? `In stone since ${y.since}` : "About the company"}</h2>{y.about && <p className="mt-5 max-w-[64ch] whitespace-pre-line text-[1.05rem] leading-relaxed text-ink-2">{y.about}</p>}</div>
            <div className="space-y-7">
              {y.works.length > 0 && <div><h3 className="font-semibold">Stones they deal in</h3><p className="mt-1.5 text-ink-2">{y.works.join(", ")}</p></div>}
              {y.services.length > 0 && <div><h3 className="font-semibold">What they do</h3><ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-2 marker:text-accent">{y.services.map((s) => <li key={s}>{s}</li>)}</ul></div>}
            </div>
          </section>
        )}
        {y.photos.length > 0 && <section className="pt-20"><h2 className="cond text-[2.3rem] sm:text-[3rem]">Yard and work</h2><div className="mt-7 columns-2 gap-3 lg:columns-3 [&>*]:mb-3">{y.photos.map((s, i) => <img key={s} src={at(s, 720)} alt={`${y.name}, photo ${i + 1}`} loading="lazy" className="w-full rounded-[12px]" />)}</div></section>}
      </div>
    </LiveStock>
  );
}
