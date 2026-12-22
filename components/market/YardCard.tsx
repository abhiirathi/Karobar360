import Link from "next/link";
import { MapPin } from "lucide-react";
import type { Yard } from "@/lib/market/types";
import { at } from "@/lib/market/stones";

/** One factory: its cover (or its stones), how much it lists, where it is. */
export default function YardCard({ y, pics }: { y: Yard; pics: string[] }) {
  const small = (p: string) => (p.startsWith("/market/stones/") ? p.replace(".webp", "-s.webp") : at(p, 720)), n = y.lots + y.blocks;
  return (
    <article className="mk-card group relative flex flex-col">
      <div className="relative m-2.5 mb-0 flex aspect-[16/10] gap-1 overflow-hidden rounded-[13px] bg-surface-2">
        {y.cover && !y.sample ? <img src={at(y.cover, 720)} alt="" loading="lazy" className="mk-zoom h-full w-full object-cover" /> : pics.slice(0, 3).map((p, i) => <img key={i} src={small(p)} alt="" loading="lazy" className="mk-zoom h-full min-w-0 flex-1 object-cover" />)}
        <span className="num absolute right-2.5 top-2.5 rounded-full bg-surface px-3 py-1 text-[0.8rem] font-medium">{n} {n === 1 ? "listing" : "listings"} in stock</span>
        {y.logo && <img src={at(y.logo, 360)} alt="" className="absolute bottom-2.5 left-2.5 size-14 rounded-xl bg-white object-contain p-1 shadow-md" />}
      </div>
      <div className="flex flex-1 flex-col p-4 pt-3.5">
        <h3 className="mk-serif text-[1.3rem] font-semibold leading-tight"><Link href={`/marketplace/${y.slug}`} className="mk-cover">{y.name}</Link></h3>
        <p className="mt-1.5 flex gap-1.5 text-[0.92rem] text-ink-2"><MapPin size={16} className="mt-0.5 shrink-0 text-ink-3" /><span className="line-clamp-2">{y.address || y.city || "India"}</span></p>
        <span className="flex-1" aria-hidden /><span aria-hidden className="mk-cta">See their stock</span>
      </div>
    </article>
  );
}
