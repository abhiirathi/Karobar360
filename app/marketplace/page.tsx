import { marketGate } from "@/lib/server/marketgate";
import Link from "next/link";
import { Camera, Search } from "lucide-react";
import { loadMarket, type Market } from "@/lib/server/market";
import { texUrl, type Tex } from "@/lib/market/stones";
import { nf } from "@/lib/market/calc";
import Rack, { type RackStone } from "@/components/market/Rack";
import Strips from "@/components/market/Strips";
import Card from "@/components/market/Slab";
import { LiveStock } from "@/components/market/live";
import { RoomTry } from "@/components/market/Room";
import SyncDemo from "@/components/market/SyncDemo";
import Calculator from "@/components/market/Calc";
import { NeedForm } from "@/components/market/Enquire";
import YardRow from "@/components/market/YardRow";

export const dynamic = "force-dynamic";

// The kinds of stone in the rack and the room, in an order that looks good side by side. `q` finds them in stock.
const KINDS: { key: Tex; name: string; q: string; tex: Tex[] }[] = [
  { key: "makrana", name: "Makrana White", q: "white", tex: ["makrana"] }, { key: "carrara", name: "Carrara", q: "carrara", tex: ["carrara"] }, { key: "travertine", name: "Travertine", q: "travertine", tex: ["travertine"] }, { key: "rainforest", name: "Rainforest Brown", q: "rainforest", tex: ["rainforest"] },
  { key: "marquina", name: "Black Marquina", q: "marquina", tex: ["marquina"] }, { key: "statuario", name: "Statuario", q: "statuario", tex: ["statuario"] }, { key: "udaipur", name: "Udaipur Green", q: "green", tex: ["udaipur"] }, { key: "onyx", name: "Honey Onyx", q: "onyx", tex: ["onyx"] },
  { key: "calacatta", name: "Calacatta Gold", q: "calacatta", tex: ["calacatta"] }, { key: "galaxy", name: "Black Galaxy", q: "black", tex: ["galaxy"] }, { key: "fantasy", name: "Fantasy Brown", q: "fantasy", tex: ["fantasy"] }, { key: "jalore", name: "Jalore Pink", q: "pink", tex: ["jalore"] }, { key: "crema", name: "Beige marble", q: "beige", tex: ["crema"] },
  { key: "kota", name: "Kota Blue", q: "kota", tex: ["kota"] }, { key: "jaisalmer", name: "Jaisalmer Yellow", q: "yellow", tex: ["jaisalmer"] },
];
const ROOM: Tex[] = ["calacatta", "statuario", "udaipur", "marquina", "travertine", "onyx", "rainforest", "fantasy", "crema", "jalore", "kota", "galaxy"];

export default async function Home() {
  await marketGate();
  const m: Market = await loadMarket().catch((e) => { console.error("market home", e); return { yards: [], listings: [], at: Date.now() }; });
  const find = (t: Tex) => m.listings.filter((x) => x.kind === "slab" && x.tex === t);
  const rack: RackStone[] = KINDS.map((k) => { const every = find(k.key), own = every.filter((x) => !x.sample), xs = own.length ? own : every; return { key: k.key, name: k.name, sample: !own.length && !!every.length, lots: xs.length, sqft: xs.reduce((a, x) => a + Math.max(0, x.sqft), 0), href: `/marketplace/stones?q=${encodeURIComponent(k.q)}` }; });
  const fresh = [...m.listings].filter((x) => x.kind === "slab").sort((a, b) => Number(!!a.sample) - Number(!!b.sample) || b.at.localeCompare(a.at));
  // One of each stone first, so the newest five are not five lots of the same block.
  const seen = new Set<string>(), first = fresh.filter((x) => (seen.has(x.name) ? false : (seen.add(x.name), true)));
  const news = [...first, ...fresh.filter((x) => !first.includes(x))].sort((a, b) => Number(!!b.photos.length) - Number(!!a.photos.length)).slice(0, 5);
  const free = m.listings.filter((x) => !x.sample).reduce((a, x) => a + Math.max(0, x.sqft), 0), real = m.yards.filter((y) => !y.sample);

  return (
    <LiveStock>
      <section className="overflow-hidden">
        <div className="mk-wrap grid gap-6 pt-6 sm:pt-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-14">
          <h1 className="cond enter text-[3.2rem] sm:text-[4.8rem] xl:text-[6rem]">Buy marble and granite straight from the yard.</h1>
          <div className="enter lg:pb-2" style={{ ["--d" as string]: "90ms" }}>
            <p className="max-w-[46ch] text-[1.1rem] leading-relaxed text-ink-2">Stock comes from each company&rsquo;s own stock book. When a slab sells, it leaves this page.</p>
            <form action="/marketplace/stones" role="search" className="mt-5 flex gap-2">
              <label className="relative min-w-0 flex-1"><span className="sr-only">Search stones</span><Search size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" /><input name="q" type="search" className="field !rounded-full !py-3.5 !pl-12" placeholder="Statuario, black granite, onyx" /></label>
              <button type="submit" className="btn btn-primary !px-6">Search</button>
            </form>
            <Link href="/marketplace/stones?photo=1" className="mk-link focusable mt-3 inline-flex items-center gap-2 rounded-md text-[0.96rem] font-medium text-accent"><Camera size={17} />Have a photo? Search with it</Link>
          </div>
        </div>
        <div className="mt-4 sm:mt-2"><Rack stones={rack} /></div>
      </section>

      <section className="mk-wrap pt-24 lg:pt-32">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3"><h2 className="cond text-[2.6rem] sm:text-[3.6rem]">Just came into stock</h2><Link href="/marketplace/stones" className="btn btn-quiet">See all {nf(m.listings.length)} stones</Link></div>
        {!real.length && news.length > 0 && <p className="mt-4 max-w-[60ch] text-[1.05rem] text-ink-2">The first companies are setting up their pages. Until then this is sample stock from our demo yard, so you can try everything.</p>}
        {news.length ? (
          <div className="mt-9 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-12">
            {news.map((x, i) => <div key={`${x.yard}/${x.id}`} className={i === 0 ? "sm:col-span-2 lg:col-span-7" : i === 1 ? "lg:col-span-5 lg:self-end" : "lg:col-span-4"}><Card x={x} big={i === 0} /></div>)}
          </div>
        ) : <p className="mt-6 max-w-[52ch] text-[1.05rem] text-ink-2">Companies are adding their stock. Post what you need below and we will look for it.</p>}
      </section>

      <section className="pt-24 lg:pt-32">
        <div className="mk-wrap"><h2 className="cond text-[2.6rem] sm:text-[3.6rem]">Start with a colour</h2></div>
        <div className="mt-9 px-1.5"><Strips listings={m.listings} /></div>
      </section>

      <section className="mt-24 bg-surface py-20 lg:mt-32 lg:py-28">
        <div className="mk-wrap">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-14"><h2 className="cond text-[2.6rem] sm:text-[3.6rem] lg:text-[4.4rem]">See the stone in a room before you see the yard</h2><p className="max-w-[46ch] text-[1.05rem] text-ink-2">Pick a room and a stone. On a slab&rsquo;s own page, the room uses the company&rsquo;s photo of that slab.</p></div>
          <div className="mt-9"><RoomTry stones={ROOM.map((t) => { const k = KINDS.find((x) => x.key === t)!; return { key: t, name: k.name, href: `/marketplace/stones?q=${encodeURIComponent(k.q)}` }; })} /></div>
        </div>
      </section>

      <section className="mk-wrap pt-24 lg:pt-32">
        <h2 className="cond max-w-[18ch] text-[2.6rem] sm:text-[3.6rem]">Why the stock here is real</h2>
        <p className="mt-4 max-w-[62ch] text-[1.05rem] text-ink-2">Companies on this marketplace run their yard on SankhyaOS. The listing and the yard&rsquo;s own stock book are the same record. Try it with this example lot.</p>
        <div className="mt-9"><SyncDemo /></div>
      </section>

      <section className="mk-wrap pt-24 lg:pt-32">
        <h2 className="cond text-[2.6rem] sm:text-[3.6rem]">How much stone do you need?</h2>
        <div className="mt-9"><Calculator listings={m.listings} /></div>
      </section>

      <section className="mk-wrap pt-24 lg:pt-32">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3"><h2 className="cond text-[2.6rem] sm:text-[3.6rem]">The companies</h2>{real.length > 1 && <p className="num text-[1.05rem] text-ink-2">{real.length} companies, {nf(free)} sq ft free today</p>}</div>
        <ul className="mt-7 divide-y divide-surface-3 border-y border-surface-3">{m.yards.slice(0, 6).map((y) => <YardRow key={y.slug} y={y} pics={m.listings.filter((x) => x.yard === y.slug && x.kind === "slab").slice(0, 3).map((x) => x.photos[0] ?? texUrl(x.tex))} />)}</ul>
        <Link href="/marketplace/companies" className="btn btn-quiet mt-6">See every company</Link>
      </section>

      <section className="relative mt-24 bg-night bg-cover bg-center text-night-ink lg:mt-32" style={{ backgroundImage: `linear-gradient(rgba(8,9,10,0.62), rgba(8,9,10,0.62)), url(${texUrl("galaxy")})` }}>
        <div className="mk-wrap grid gap-10 py-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-28">
          <div><h2 className="cond text-[2.6rem] sm:text-[3.6rem]">Can&rsquo;t find it? Say what you need.</h2><p className="mt-5 max-w-[42ch] text-[1.05rem] text-night-ink/75">Describe the job once. Companies with matching stock get it and reply to you with a price.</p></div>
          <NeedForm />
        </div>
      </section>

      <section className="mk-wrap pt-24 lg:pt-32">
        <div className="grid overflow-hidden rounded-[3px] bg-surface lg:grid-cols-2">
          <div className="min-h-64 bg-cover bg-center" style={{ backgroundImage: `url(${texUrl("rainforest")})` }} role="img" aria-label="Drawing of Rainforest Brown marble" />
          <div className="p-7 sm:p-12"><h2 className="cond text-[2.4rem] sm:text-[3.2rem]">Have stone to sell?</h2><p className="mt-4 max-w-[46ch] text-[1.05rem] text-ink-2">Your company gets its own page, and your SankhyaOS stock fills it. Add a lot and it is listed. Bill it and it is gone. Enquiries come to your dashboard, ready to reserve or invoice.</p><div className="mt-7 flex flex-wrap gap-2"><Link href="/marketplace/sell" className="btn btn-primary">See how it works</Link><Link href="/stone?v=market" className="btn btn-quiet">Open my page</Link></div></div>
        </div>
      </section>
    </LiveStock>
  );
}
