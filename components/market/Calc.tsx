"use client";
import { useState } from "react";
import Link from "next/link";
import { WASTE, nf, numText, stoneKg, stoneNeed } from "@/lib/market/calc";
import type { Listing } from "@/lib/market/types";
import { useStoneHref, useWhere } from "./where";
import { Pic } from "./Slab";
import { texUrl } from "@/lib/market/stones";
import { useLiveMap } from "./live";

export function useArea(l0 = "14", w0 = "12") {
  const [l, setL] = useState(l0), [w, setW] = useState(w0), [waste, setWaste] = useState(8);
  return { l, w, setL, setW, waste, setWaste, area: (Number(l) || 0) * (Number(w) || 0) };
}
export function AreaInputs({ a }: { a: ReturnType<typeof useArea> }) {
  const box = "field num !text-[1.05rem]";
  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="mb-1 block text-[0.88rem] text-ink-2">Length, feet</span><input className={box} inputMode="decimal" value={a.l} onChange={(e) => a.setL(numText(e.target.value))} /></label>
        <label className="block"><span className="mb-1 block text-[0.88rem] text-ink-2">Width, feet</span><input className={box} inputMode="decimal" value={a.w} onChange={(e) => a.setW(numText(e.target.value))} /></label>
      </div>
      <div role="group" aria-label="What it is for" className="mt-3 flex flex-wrap gap-1.5">
        {WASTE.map((w) => <button key={w.key} type="button" className="chip focusable" data-on={a.waste === w.key} aria-pressed={a.waste === w.key} onClick={() => a.setWaste(w.key)}>{w.label}</button>)}
      </div>
    </div>
  );
}

/** Home page: a room's size in, the stone to buy out, and lots that have that much free. */
export default function Calculator({ listings }: { listings: Listing[] }) {
  const a = useArea(), href = useStoneHref(), w = useWhere();
  const { map } = useLiveMap();
  const slab = 58, need = stoneNeed({ area: a.area, waste: a.waste, slabSqft: slab });
  const free = (x: Listing) => (map ? map[`${x.yard}/${x.id}`]?.[0] ?? 0 : x.sqft);
  const fits = listings.filter((x) => x.kind === "slab" && need.buy > 0 && free(x) >= need.buy).sort((p, q) => free(p) - free(q)).slice(0, 3);
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <div>
        <AreaInputs a={a} />
        <p className="mt-7 text-[1.05rem] text-ink-2">Buy about</p>
        <p className="cond num text-[4.2rem] sm:text-[5.4rem]">{nf(need.buy)} sq ft</p>
        <p className="mt-2 max-w-[46ch] text-[0.98rem] text-ink-2">That is {nf(a.area)} sq ft to cover and {a.waste}% extra for cutting: roughly {need.slabs} slab{need.slabs === 1 ? "" : "s"} of {slab} sq ft, about {nf(Math.round(stoneKg(need.buy, 18) / 10) * 10)} kg at 18 mm. A site measurement comes before the order.</p>
      </div>
      <div>
        <h3 className="text-[1.08rem] font-semibold">{fits.length ? "Lots with enough free today" : "No single lot has that much free today"}</h3>
        <ul className="mt-4 divide-y divide-surface-3">
          {fits.map((x) => (
            <li key={`${x.yard}/${x.id}`}><Link href={href(x)} className="focusable group flex items-center gap-4 py-3">
              <span className="slabpic h-16 w-28 shrink-0"><Pic src={x.photos[0] ?? texUrl(x.tex)} alt="" sizes="112px" /></span>
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold group-hover:text-accent">{x.name}</span><span className="block truncate text-[0.9rem] text-ink-2">{x.sample ? "Sample stock" : x.company}</span></span>
              <span className="num shrink-0 text-right text-[0.95rem]">{nf(free(x))} sq ft</span>
            </Link></li>
          ))}
        </ul>
        {!fits.length && <p className="mt-2 text-ink-2">Two lots of the same block can be matched. Get quotes and companies will tell you what they can put together.</p>}
        <Link href={fits.length ? `${w.main}/marketplace/stones?area=${need.buy}` : `${w.main}/marketplace/requirement`} className="btn btn-quiet mt-5">{fits.length ? "See every lot with enough" : "Get quotes"}</Link>
      </div>
    </div>
  );
}
