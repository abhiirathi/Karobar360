"use client";
import { ViewTransition } from "react";
import Link from "next/link";
import type { Listing } from "@/lib/market/types";
import { stoneHref } from "@/lib/market/project";
import { cmToFtIn, nf } from "@/lib/market/calc";
import { at, texUrl } from "@/lib/market/stones";
import { Free, useLive } from "./live";
import { SaveButton } from "./saved";

const set = (src: string) => (src.startsWith("/api/market/img/") ? [360, 720, 1280].map((w) => `${src}?w=${w} ${w}w`).join(", ") : /^\/market\/stones\/[a-z]+\.webp$/.test(src) ? `${src.replace(".webp", "-s.webp")} 640w, ${src} 1600w` : undefined);

export const light = (e: React.PointerEvent<HTMLElement>) => {
  const el = e.currentTarget, r = el.getBoundingClientRect();
  el.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
  el.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
};

export function Pic({ src, alt, sizes = "(min-width: 1024px) 30vw, (min-width: 640px) 46vw, 92vw", eager, className = "" }: { src: string; alt: string; sizes?: string; eager?: boolean; className?: string }) {
  return <img src={at(src, 720)} srcSet={set(src)} sizes={sizes} alt={alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" className={className} />;
}

export const sizeOf = (x: Listing) => (x.l && x.w ? (x.kind === "block" ? `${cmToFtIn(x.l)} × ${cmToFtIn(x.w)}${x.h ? ` × ${cmToFtIn(x.h)}` : ""}` : `${cmToFtIn(x.l)} × ${cmToFtIn(x.w)}`) : "");
export const specOf = (x: Listing) => (x.kind === "block" ? ["Block", x.tonnes ? `${x.tonnes} tonnes` : "", sizeOf(x)] : [x.thicknessMm ? `${x.thicknessMm} mm` : "", x.finish.toLowerCase(), sizeOf(x)]).filter(Boolean).join(", ");

/** One stone in a list. */
export default function Card({ x, eager, big, company = true }: { x: Listing; eager?: boolean; big?: boolean; company?: boolean }) {
  const l = useLive(x);
  const drawn = !x.photos.length;
  return (
    <article className="card group relative" data-sold={l.sold}>
      <Link href={stoneHref(x)} className="focusable block rounded-[3px]" onPointerMove={(e) => { const p = e.currentTarget.querySelector<HTMLElement>(".slabpic"); if (p) { const r = p.getBoundingClientRect(); p.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`); p.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`); } }}>
        <ViewTransition name={`stone-${x.yard}-${x.id}`} share="slab" default="none">
          <div className={`slabpic ${big ? "aspect-[8/5.4]" : "aspect-[8/5]"}`}>
            <Pic src={x.photos[0] ?? texUrl(x.tex)} alt={drawn ? `Drawing of ${x.name}` : `${x.name}, ${x.kind === "block" ? "block" : "slab"} at ${x.company}`} eager={eager} sizes={big ? "(min-width: 1024px) 58vw, 92vw" : undefined} />
            {(x.sample || drawn) && <span className="absolute bottom-2.5 left-2.5 z-10 rounded-full bg-black/55 px-2.5 py-1 text-[0.76rem] text-white backdrop-blur">{x.sample ? "Sample stock" : "Drawing, ask for photos"}</span>}
          </div>
        </ViewTransition>
        <div className="mt-3 flex items-baseline justify-between gap-4">
          <h3 className={`${big ? "cond text-[2rem] sm:text-[2.6rem]" : "text-[1.08rem] font-semibold tracking-tight"} min-w-0`}>{x.name}</h3>
          <span className="num shrink-0 text-[0.98rem] font-semibold">{x.kind === "block" ? "Ask price" : l.rate ? <>₹{nf(l.rate)} <span className="font-normal text-ink-3">per sq ft</span></> : "Ask price"}</span>
        </div>
        <p className="mt-0.5 text-[0.92rem] text-ink-2">{specOf(x)}</p>
        <p className="mt-1.5 text-[0.92rem]"><Free x={x} /></p>
        {company && <p className="mt-0.5 truncate text-[0.88rem] text-ink-3">{x.company}{x.city && `, ${x.city}`}</p>}
      </Link>
      <SaveButton x={x} />
    </article>
  );
}
