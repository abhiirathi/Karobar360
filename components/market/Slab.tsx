"use client";
import { ViewTransition } from "react";
import Link from "next/link";
import type { Listing } from "@/lib/market/types";
import { useStoneHref, useWhere } from "./where";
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
  if (!p) return <span className={`text-ink-2 ${big ? "text-[1.35rem]" : "text-[0.95rem]"}`}>Ask price</span>;
  return (
    <span className="num block">
      <span className={`font-semibold ${big ? "text-[1.9rem] tracking-tight" : "text-[1.02rem]"}`}>{p.main}</span> <span className="text-[0.9rem] text-ink-2">{p.unit}</span>
      {(p.also || x.nego) && <span className="block text-[0.86rem] text-ink-3">{[p.also, x.nego ? "Open to offers" : ""].filter(Boolean).join(". ")}</span>}
    </span>
  );
}

const label = (x: Listing) => (x.sample ? "Sample stock" : !x.photos.length ? "Drawing, ask for photos" : "");
const alt = (x: Listing) => (x.photos.length ? `${x.name}, ${x.kind === "block" ? "block" : "slab"} at ${x.company}` : `Drawing of ${x.name}`);

/** One stone as a picture: the slab first, its facts under it, no frame around them. */
export default function Card({ x, eager, company = true, fresh }: { x: Listing; eager?: boolean; company?: boolean; /** came into stock while the page was open */ fresh?: boolean }) {
  const href = useStoneHref(), here = useWhere().slug;
  const l = useLive(x);
  return (
    <article className="card group relative" data-sold={l.sold} data-fresh={fresh || undefined}>
      <Link href={href(x)} className="focusable block rounded-[3px]">
        <ViewTransition name={`stone-${x.yard}-${x.id}`} share="slab" default="none">
          <div className="slabpic aspect-[8/5]" onPointerMove={light}>
            <Pic src={x.photos[0] ?? texUrl(x.tex)} alt={alt(x)} eager={eager} />
            {fresh && !l.sold && <span className="absolute left-2.5 top-2.5 z-10 rounded-full bg-accent px-2.5 py-1 text-[0.76rem] font-medium text-accent-ink">Just added</span>}
            {l.sold && <span className="sold-tag absolute inset-0 z-10 grid place-items-center"><span className="rounded-full bg-black/70 px-4 py-2 font-medium text-white">Sold out</span></span>}
            {label(x) && !l.sold && <span className="absolute bottom-2.5 left-2.5 z-10 rounded-full bg-black/60 px-2.5 py-1 text-[0.76rem] text-white">{label(x)}</span>}
          </div>
        </ViewTransition>
        <div className="mt-3 flex items-start justify-between gap-4"><h3 className="min-w-0 text-[1.1rem] font-semibold tracking-tight">{x.name}</h3><span className="shrink-0 text-right leading-tight"><Price x={x} /></span></div>
        <p className="mt-0.5 text-[0.92rem] text-ink-2">{specOf(x)}</p>
        <p className="mt-1 text-[0.92rem]"><Free x={x} />{company && here !== x.yard && <span className="text-ink-3">, {x.company}</span>}</p>
      </Link>
      <SaveButton x={x} />
    </article>
  );
}

/** One stone as a line of the stock board. */
export function StockRow({ x, company = true, fresh }: { x: Listing; company?: boolean; fresh?: boolean }) {
  const href = useStoneHref();
  const l = useLive(x);
  return (
    <li className="card relative" data-sold={l.sold} data-fresh={fresh || undefined}>
      <Link href={href(x)} className="focusable mk-row px-3 py-2.5 sm:px-4">
        <span className="slabpic row-span-2 aspect-[8/5] w-full min-[900px]:row-span-1"><Pic src={x.photos[0] ?? texUrl(x.tex)} alt={alt(x)} sizes="130px" /></span>
        <span className="min-w-0"><span className="block truncate font-semibold tracking-tight">{x.name}</span><span className="block truncate text-[0.88rem] text-ink-3">{x.sample ? "Sample stock" : company ? `${x.company}${x.city ? `, ${x.city}` : ""}` : x.code}</span></span>
        <span className="hidden truncate text-[0.92rem] text-ink-2 min-[900px]:block">{specOf(x)}</span>
        <span className="col-start-2 text-[0.92rem] min-[900px]:col-start-auto"><Free x={x} /></span>
        <span className="col-start-3 row-start-1 text-right text-[0.95rem] leading-tight min-[900px]:col-start-auto min-[900px]:row-start-auto min-[900px]:text-left"><Price x={x} /></span>
        <span className="hidden min-[900px]:block" aria-hidden />
      </Link>
      <span className="absolute right-3 top-1/2 hidden -translate-y-1/2 min-[900px]:block"><SaveButton x={x} bare /></span>
    </li>
  );
}
