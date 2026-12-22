"use client";
import { ViewTransition } from "react";
import Link from "next/link";
import type { Listing } from "@/lib/market/types";
import { stoneHref } from "@/lib/market/project";
import { cmToFtIn, priceText } from "@/lib/market/calc";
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

/** The price as the company shows it, following the live figure. */
export function Price({ x, big }: { x: Listing; big?: boolean }) {
  const l = useLive(x), p = priceText(x, l.rate);
  if (!p) return <span className={`text-ink-2 ${big ? "text-[1.35rem]" : "text-[0.98rem]"}`}>Price on request</span>;
  return (
    <span className="num block">
      <span className={`font-semibold ${big ? "text-[1.9rem] tracking-tight" : "text-[1.12rem]"}`}>{p.main}</span> <span className="text-[0.9rem] text-ink-2">{p.unit}</span>
      {(p.also || x.nego) && <span className="block text-[0.86rem] text-ink-3">{[p.also, x.nego ? "Open to offers" : ""].filter(Boolean).join(". ")}</span>}
    </span>
  );
}

/** One stone in a list. */
export default function Card({ x, eager, company = true }: { x: Listing; eager?: boolean; company?: boolean }) {
  const l = useLive(x), drawn = !x.photos.length, second = x.photos[1];
  return (
    <article className="card mk-card group relative flex flex-col" data-sold={l.sold}>
      <ViewTransition name={`stone-${x.yard}-${x.id}`} share="slab" default="none">
        <div className="slabpic m-2.5 mb-0 aspect-[4/3]" onPointerMove={light}>
          <Pic src={x.photos[0] ?? texUrl(x.tex)} alt={drawn ? `Drawing of ${x.name}` : `${x.name}, ${x.kind === "block" ? "block" : "slab"} at ${x.company}`} eager={eager} sizes="(min-width: 1280px) 22vw, (min-width: 640px) 44vw, 92vw" />
          {(x.sample || drawn) && <span className="absolute left-2.5 top-2.5 z-10 rounded-full bg-black/60 px-2.5 py-1 text-[0.76rem] text-white">{x.sample ? "Sample stock" : "Drawing, ask for photos"}</span>}
          {second && <span className="absolute bottom-2.5 right-2.5 z-10 size-15 overflow-hidden rounded-[10px] border-2 border-white shadow-md"><img src={at(second, 360)} alt="" loading="lazy" className="h-full w-full object-cover" /></span>}
        </div>
      </ViewTransition>
      <div className="flex flex-1 flex-col p-4 pt-3.5">
        <h3 className="mk-serif text-[1.3rem] font-semibold leading-tight"><Link href={stoneHref(x)} className="mk-cover">{x.name}</Link></h3>
        <p className="mt-1 truncate text-[0.9rem] text-ink-2">{company ? x.company : specOf(x)}</p>
        {company && <p className="truncate text-[0.88rem] text-ink-3">{specOf(x)}</p>}
        <div className="mt-3.5 flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5 border-t border-surface-3 pt-3.5"><Price x={x} /><span className="rounded-full bg-surface-2/80 px-3 py-1 text-[0.86rem]"><Free x={x} /></span></div>
        <span className="flex-1" aria-hidden /><span aria-hidden className="mk-cta">View details</span>
      </div>
      <SaveButton x={x} />
    </article>
  );
}
