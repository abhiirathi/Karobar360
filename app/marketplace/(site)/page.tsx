import Link from "next/link";
import { Camera, MessagesSquare, Ruler, Search } from "lucide-react";
import { marketGate } from "@/lib/server/marketgate";
import { loadMarket, type Market } from "@/lib/server/market";
import { texUrl, type Tex } from "@/lib/market/stones";
import { nf } from "@/lib/market/calc";
import Rack, { type RackStone } from "@/components/market/Rack";
import { StockRow } from "@/components/market/Slab";
import Strips from "@/components/market/Strips";
import SyncDemo from "@/components/market/SyncDemo";
import YardRow from "@/components/market/YardRow";
import { RoomTry } from "@/components/market/Room";
import { FreeNow, LiveStock } from "@/components/market/live";

export const dynamic = "force-dynamic";

const KINDS: { key: Tex; name: string; q: string; tex: Tex[] }[] = [
  { key: "makrana", name: "Makrana White", q: "white", tex: ["makrana"] }, { key: "carrara", name: "Carrara", q: "carrara", tex: ["carrara"] }, { key: "travertine", name: "Travertine", q: "travertine", tex: ["travertine"] }, { key: "rainforest", name: "Rainforest Brown", q: "rainforest", tex: ["rainforest"] },
  { key: "marquina", name: "Black Marquina", q: "marquina", tex: ["marquina"] }, { key: "statuario", name: "Statuario", q: "statuario", tex: ["statuario"] }, { key: "udaipur", name: "Udaipur Green", q: "green", tex: ["udaipur"] }, { key: "onyx", name: "Honey Onyx", q: "onyx", tex: ["onyx"] },
  { key: "calacatta", name: "Calacatta Gold", q: "calacatta", tex: ["calacatta"] }, { key: "galaxy", name: "Black Galaxy", q: "black", tex: ["galaxy"] }, { key: "fantasy", name: "Fantasy Brown", q: "fantasy", tex: ["fantasy"] }, { key: "jalore", name: "Jalore Pink", q: "pink", tex: ["jalore"] }, { key: "crema", name: "Beige marble", q: "beige", tex: ["crema"] },
  { key: "kota", name: "Kota Blue", q: "kota", tex: ["kota"] }, { key: "jaisalmer", name: "Jaisalmer Yellow", q: "yellow", tex: ["jaisalmer"] },
];
const ROOM: Tex[] = ["calacatta", "statuario", "udaipur", "marquina", "travertine", "onyx", "rainforest", "fantasy", "crema", "jalore", "kota", "galaxy"];
const TOOLS = [
  { h: "/marketplace/stones?photo=1", i: Camera, t: "Match a photo", d: "Find the nearest slabs to a stone you saw" }, { h: "/marketplace/planner", i: Ruler, t: "Plan a project", d: "Rooms in, stone to buy and lots that fit out" },
  { h: "/marketplace/requirement", i: MessagesSquare, t: "Get quotes", d: "Say it once, up to five suppliers answer" },
];

export default async function Today() {
  await marketGate();
  const m: Market = await loadMarket().catch((e) => { console.error("market home", e); return { yards: [], listings: [], at: Date.now() }; });
  const find = (t: Tex) => m.listings.filter((x) => x.kind === "slab" && x.tex === t);
  const rack: RackStone[] = KINDS.map((k) => { const every = find(k.key), own = every.filter((x) => !x.sample), xs = own.length ? own : every; return { key: k.key, name: k.name, sample: !own.length && !!every.length, lots: xs.length, sqft: xs.reduce((a, x) => a + Math.max(0, x.sqft), 0), href: `/marketplace/stones?q=${encodeURIComponent(k.q)}` }; });
  const fresh = m.listings.filter((x) => x.kind === "slab").sort((a, b) => Number(!!a.sample) - Number(!!b.sample) || b.at.localeCompare(a.at));
  // One of each stone first, so the newest eight are not eight lots of the same block.
  const seen = new Set<string>(), first = fresh.filter((x) => (seen.has(x.name) ? false : (seen.add(x.name), true)));
  const news = [...first, ...fresh.filter((x) => !first.includes(x))].slice(0, 8);
  const real = m.yards.some((y) => !y.sample), blocks = m.listings.filter((x) => x.kind === "block").length;

  return (
    <LiveStock>
      <div className="mk-wrap pt-6 sm:pt-9">
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_25rem] xl:items-end">
          <h1 className="cond enter max-w-[16ch] text-[3.1rem] sm:text-[4.6rem] 2xl:text-[5.4rem]">Stone standing in the yard this minute</h1>
          <form action="/marketplace/stones" role="search" className="enter flex gap-2 xl:pb-2" style={{ ["--d" as string]: "80ms" }}><label className="relative min-w-0 flex-1"><span className="sr-only">Search stones</span><Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" /><input name="q" type="search" className="field !py-3.5 !pl-11" placeholder="Statuario, black granite, lot no." /></label><button type="submit" className="btn btn-primary !px-5">Search</button></form>
        </div>
        <div className="mt-5 grid gap-3 lg:grid-cols-4">
          <div className="mk-marble flex flex-col justify-between rounded-[18px] p-5 lg:row-span-1"><p className="text-white/85">Free to buy now</p><FreeNow start={m.listings.reduce((a, x) => a + Math.max(0, x.sqft), 0)} /><p className="num text-[0.92rem] text-white/85">{nf(m.listings.length - blocks)} slab lots and {nf(blocks)} blocks, {m.yards.length} {m.yards.length === 1 ? "yard" : "yards"}</p></div>
          {TOOLS.map((t) => <Link key={t.t} href={t.h} className="focusable group mk-panel flex items-start gap-3.5 p-5 transition-colors hover:bg-accent-soft lg:flex-col lg:justify-between"><t.i size={24} strokeWidth={1.7} className="shrink-0 text-accent" /><span><span className="block text-[1.12rem] font-semibold tracking-tight">{t.t}</span><span className="mt-0.5 block text-[0.92rem] text-ink-2">{t.d}</span></span></Link>)}
        </div>
      </div>
      <div className="mt-6 overflow-hidden"><Rack stones={rack} /></div>

      <section className="mk-wrap pt-16">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3"><div><h2 className="mk-h2">Stock board</h2><p className="mt-1 text-ink-2">{real ? "Newest first. A slab that is billed or reserved leaves this list by itself." : "Sample stock from our demo yard, until the first suppliers go live."}</p></div><Link href="/marketplace/stones" className="btn btn-quiet !bg-surface">See all {nf(m.listings.length - blocks)} lots</Link></div>
        {news.length ? <ul className="mk-panel mt-5 divide-y divide-surface-2 overflow-hidden">{news.map((x) => <StockRow key={`${x.yard}/${x.id}`} x={x} />)}</ul> : <p className="mk-panel mt-5 p-7 text-ink-2">Nothing is listed at this moment. Get quotes, and we will find your stone.</p>}
      </section>

      <section className="mk-wrap pt-20"><h2 className="mk-h2">Walk along the colours</h2><div className="mt-5"><Strips listings={m.listings} /></div></section>

      <section className="mk-wrap pt-20">
        <div className="mk-panel p-4 sm:p-7"><h2 className="mk-h2">Lay it in a room</h2><p className="mt-1 max-w-[60ch] text-ink-2">On a slab&rsquo;s own page, the room uses the company&rsquo;s photo of that slab.</p><div className="mt-5"><RoomTry stones={ROOM.map((t) => { const k = KINDS.find((x) => x.key === t)!; return { key: t, name: k.name, href: `/marketplace/stones?q=${encodeURIComponent(k.q)}` }; })} /></div></div>
      </section>

      <section className="mk-wrap pt-20"><h2 className="mk-h2">Why the numbers are right</h2><p className="mt-1 max-w-[66ch] text-ink-2">These companies run their yard on SankhyaOS. The board and the yard&rsquo;s own stock book are the same record. Bill a few slabs of this example lot and watch.</p><div className="mt-5"><SyncDemo /></div></section>

      <section className="mk-wrap pt-20">
        <div className="flex flex-wrap items-end justify-between gap-4"><h2 className="mk-h2">Yards</h2><Link href="/marketplace/companies" className="btn btn-quiet !bg-surface">See every yard</Link></div>
        <ul className="mk-panel mt-5 divide-y divide-surface-2 px-5 sm:px-7">{[...m.yards].sort((a, b) => Number(!!a.sample) - Number(!!b.sample)).slice(0, 5).map((y) => <YardRow key={y.slug} y={y} pics={m.listings.filter((x) => x.yard === y.slug && x.kind === "slab").slice(0, 3).map((x) => x.photos[0] ?? texUrl(x.tex))} />)}</ul>
      </section>
    </LiveStock>
  );
}
