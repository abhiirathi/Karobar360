import Link from "next/link";
import { nf } from "@/lib/market/calc";
import type { Yard } from "@/lib/market/types";
import { at } from "@/lib/market/stones";

/** One company in a list: who they are, what they hold now, and three of their stones. */
export default function YardRow({ y, pics }: { y: Yard; pics: string[] }) {
  return (
    <li>
      <Link href={`/marketplace/${y.slug}`} className="focusable group grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-5 gap-y-4 py-6 md:grid-cols-[4.5rem_minmax(0,1fr)_auto]">
        {y.logo ? <img src={at(y.logo, 360)} alt="" className="size-14 rounded-[3px] bg-white object-contain md:size-18" /> : <span aria-hidden className="cond grid size-14 place-items-center rounded-[3px] bg-surface text-[1.9rem] md:size-18">{y.name.slice(0, 1)}</span>}
        <span className="min-w-0"><span className="block text-[1.25rem] font-semibold tracking-tight group-hover:text-accent sm:text-[1.4rem]">{y.name}</span><span className="mt-0.5 block text-ink-2">{y.tagline || y.works.slice(0, 4).join(", ")}</span><span className="num mt-1 block text-[0.92rem] text-ink-3">{[y.city, y.lots ? `${y.lots} slab lot${y.lots === 1 ? "" : "s"}` : "", y.blocks ? `${y.blocks} block${y.blocks === 1 ? "" : "s"}` : "", y.sqft ? `${nf(y.sqft)} sq ft free` : ""].filter(Boolean).join(", ")}</span></span>
        <span className="col-span-2 flex gap-1.5 md:col-span-1">{pics.map((p, i) => <span key={i} className="slabpic h-18 w-28 flex-1 md:w-32 md:flex-none"><img src={p.startsWith("/market/stones/") ? p.replace(".webp", "-s.webp") : at(p, 360)} alt="" loading="lazy" /></span>)}</span>
      </Link>
    </li>
  );
}
