import Link from "next/link";
import { ArrowRight, Heart, MapPin, PhoneCall, Search } from "lucide-react";
import { marketGate } from "@/lib/server/marketgate";
import { loadMarket, type Market } from "@/lib/server/market";
import { texUrl, type Tex } from "@/lib/market/stones";
import { nf } from "@/lib/market/calc";
import Card from "@/components/market/Slab";
import SearchBox from "@/components/market/SearchBox";
import YardCard from "@/components/market/YardCard";
import { RoomTry } from "@/components/market/Room";
import { LiveStock } from "@/components/market/live";

export const dynamic = "force-dynamic";

const KINDS: { key: Tex; name: string; q: string; tex: Tex[] }[] = [
  { key: "makrana", name: "Makrana White", q: "white", tex: ["makrana"] }, { key: "carrara", name: "Carrara", q: "carrara", tex: ["carrara"] }, { key: "travertine", name: "Travertine", q: "travertine", tex: ["travertine"] }, { key: "rainforest", name: "Rainforest Brown", q: "rainforest", tex: ["rainforest"] },
  { key: "marquina", name: "Black Marquina", q: "marquina", tex: ["marquina"] }, { key: "statuario", name: "Statuario", q: "statuario", tex: ["statuario"] }, { key: "udaipur", name: "Udaipur Green", q: "green", tex: ["udaipur"] }, { key: "onyx", name: "Honey Onyx", q: "onyx", tex: ["onyx"] },
  { key: "calacatta", name: "Calacatta Gold", q: "calacatta", tex: ["calacatta"] }, { key: "galaxy", name: "Black Galaxy", q: "black", tex: ["galaxy"] }, { key: "fantasy", name: "Fantasy Brown", q: "fantasy", tex: ["fantasy"] }, { key: "jalore", name: "Jalore Pink", q: "pink", tex: ["jalore"] }, { key: "crema", name: "Beige marble", q: "beige", tex: ["crema"] },
  { key: "kota", name: "Kota Blue", q: "kota", tex: ["kota"] }, { key: "jaisalmer", name: "Jaisalmer Yellow", q: "yellow", tex: ["jaisalmer"] },
];
const ROOM: Tex[] = ["calacatta", "statuario", "udaipur", "marquina", "travertine", "onyx", "rainforest", "fantasy", "crema", "jalore", "kota", "galaxy"];
const CHIPS = [["Marble", "material=marble"], ["Granite", "material=granite"], ["Onyx", "material=onyx"], ["Sandstone", "material=sandstone"], ["Quartzite", "material=quartzite"], ["Imported", "from=imported"]] as const;
const TILES = [["Marble", "statuario", "material=marble"], ["Granite", "tanbrown", "material=granite"], ["White", "calacatta", "colour=white"], ["Black", "galaxy", "colour=black"], ["Beige", "crema", "colour=beige"], ["Green", "udaipur", "colour=green"], ["Onyx", "onyx", "material=onyx"], ["Sandstone", "jaisalmer", "material=sandstone"]] as const;
const STEPS = [[Search, "Search", "By name, colour, factory or a photo of a stone you like."], [Heart, "Save", "Compare photos, sizes and prices side by side."], [MapPin, "Ask and visit", "Message the factory, hold your slabs, then see them in person."]] as const;

export default async function Home() {
  await marketGate();
  const m: Market = await loadMarket().catch((e) => { console.error("market home", e); return { yards: [], listings: [], at: Date.now() }; });
  const fresh = m.listings.filter((x) => x.kind === "slab").sort((a, b) => Number(!!a.sample) - Number(!!b.sample) || b.at.localeCompare(a.at));
  // One of each stone first, so the newest eight are not eight lots of the same block.
  const seen = new Set<string>(), first = fresh.filter((x) => (seen.has(x.name) ? false : (seen.add(x.name), true)));
  const news = [...first, ...fresh.filter((x) => !first.includes(x))].slice(0, 8);
  const yards = [...m.yards].sort((a, b) => Number(!!a.sample) - Number(!!b.sample) || b.lots + b.blocks - a.lots - a.blocks).slice(0, 4);
  const more = (href: string, t: string) => <Link href={href} className="focusable mk-link inline-flex shrink-0 items-center gap-2 rounded-md font-medium text-accent">{t}<ArrowRight size={17} /></Link>;

  return (
    <LiveStock>
      <section className="mk-hero">
        <picture><source media="(max-width: 700px)" srcSet="/market/hall-m.webp" /><img src="/market/hall.webp" srcSet="/market/hall-s.webp 1200w, /market/hall.webp 2080w" sizes="100vw" alt="" fetchPriority="high" className="mk-hero-pic" /></picture>
        <div className="mk-wrap relative flex min-h-[inherit] flex-col items-center justify-center pb-14 pt-28 text-center text-white">
          <h1 className="mk-serif enter max-w-[17ch] text-[2.9rem] font-medium leading-[1.04] sm:text-[4.3rem] xl:text-[5.2rem]">The slab you want is standing in <em>Rajasthan.</em></h1>
          <p className="enter mt-5 max-w-[50ch] text-[1.08rem] text-white/90 sm:text-[1.18rem]" style={{ ["--d" as string]: "80ms" }}>Marble and granite in stock at the factory today. Pick your slabs and deal with the owner, with no agent between you.</p>
          <div className="enter mt-8 w-full max-w-[47rem]" style={{ ["--d" as string]: "150ms" }}><SearchBox /></div>
          <nav aria-label="Kinds of stone" className="enter mt-5 flex flex-wrap justify-center gap-2" style={{ ["--d" as string]: "210ms" }}>{CHIPS.map(([l, q]) => <Link key={l} href={`/marketplace/stones?${q}`} className="focusable rounded-full bg-surface px-4.5 py-2.5 text-[0.95rem] font-medium text-ink transition-colors hover:bg-accent hover:text-accent-ink">{l}</Link>)}</nav>
        </div>
      </section>

      <section className="mk-wrap pt-16 sm:pt-20">
        <h2 className="mk-h2">Start with a stone or a colour</h2>
        <ul className="mt-8 grid grid-cols-4 gap-x-3 gap-y-6 sm:gap-x-4 xl:grid-cols-8">{TILES.map(([l, t, q]) => <li key={l}><Link href={`/marketplace/stones?${q}`} className="focusable group block rounded-[16px] text-center"><span className="block overflow-hidden rounded-[16px] bg-surface-2"><img src={`/market/tiles/${t}.webp`} alt="" loading="lazy" className="mk-zoom aspect-square w-full object-cover" /></span><span className="mt-2.5 block text-[0.9rem] font-medium sm:text-base group-hover:text-accent">{l}</span></Link></li>)}</ul>
      </section>

      <section className="mk-wrap pt-20 sm:pt-28">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3"><div><h2 className="mk-h2">Just in at the factories</h2><p className="mt-2 text-ink-2">{m.yards.some((y) => !y.sample) ? "The newest slabs, straight from each factory's stock." : "Sample stock for now, until the first factories go live."}</p></div>{more("/marketplace/stones", `See all ${nf(m.listings.length)} stones`)}</div>
        {news.length ? <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{news.map((x) => <Card key={`${x.yard}/${x.id}`} x={x} />)}</div> : <p className="mk-card mt-8 p-8 text-ink-2">Nothing is listed at this moment. Request a callback and we will find your stone.</p>}
      </section>

      <section className="mk-wrap pt-20 sm:pt-28">
        <h2 className="mk-h2 max-w-[20ch]">See it in a room before you travel to see it</h2>
        <div className="mt-8"><RoomTry stones={ROOM.map((t) => { const k = KINDS.find((x) => x.key === t)!; return { key: t, name: k.name, href: `/marketplace/stones?q=${encodeURIComponent(k.q)}` }; })} /></div>
      </section>

      <section className="mk-wrap pt-20 sm:pt-28">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3"><div><h2 className="mk-h2">Know which yard to visit</h2><p className="mt-2 text-ink-2">Look through a factory&rsquo;s stock first, then go and see it.</p></div>{more("/marketplace/companies", "See all factories")}</div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{yards.map((y) => <YardCard key={y.slug} y={y} pics={m.listings.filter((x) => x.yard === y.slug && x.kind === "slab").slice(0, 3).map((x) => x.photos[0] ?? texUrl(x.tex))} />)}</div>
      </section>

      <section className="mk-wrap pt-20 sm:pt-28">
        <h2 className="mk-h2">From search to slab</h2>
        <ol className="mt-8 grid gap-y-8 border-t border-surface-3 pt-8 md:grid-cols-3 md:gap-x-12">{STEPS.map(([I, t, d]) => <li key={t} className="flex gap-4"><I size={26} strokeWidth={1.6} className="mt-1 shrink-0 text-accent" aria-hidden /><div><h3 className="mk-serif text-[1.45rem] font-semibold leading-tight">{t}</h3><p className="mt-1.5 max-w-[34ch] text-ink-2">{d}</p></div></li>)}</ol>
        <div className="relative mt-14 overflow-hidden rounded-[24px] bg-night bg-cover bg-center px-6 py-12 text-white sm:px-12 sm:py-14" style={{ backgroundImage: `linear-gradient(90deg, rgba(38,22,14,0.93), rgba(38,22,14,0.55)), url(${texUrl("tanbrown")})` }}>
          <div className="flex flex-wrap items-center justify-between gap-7"><div><h2 className="mk-h2 max-w-[18ch]">Can&rsquo;t find the stone you have in mind?</h2><p className="mt-3 max-w-[46ch] text-white/85">Tell us what it looks like and how much you need. Factories that have it will call you.</p></div><Link href="/marketplace/requirement" className="btn !h-13 !rounded-2xl bg-surface !px-7 text-[1rem] text-ink hover:bg-white"><PhoneCall size={18} />Request a callback</Link></div>
        </div>
      </section>
    </LiveStock>
  );
}
