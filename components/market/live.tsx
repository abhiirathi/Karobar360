"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { Listing, LiveMap } from "@/lib/market/types";

// Live stock on every open page: asks what is free every few seconds while the page is in view, and tells the cards what changed.
const EVERY = 8_000;
type Live = { map: LiveMap | null; at: number; ok: boolean; hits: Map<string, number> };
const Ctx = createContext<Live>({ map: null, at: 0, ok: true, hits: new Map() });

export function LiveStock({ children, yard }: { children: React.ReactNode; yard?: string }) {
  const [s, set] = useState<Live>({ map: null, at: 0, ok: true, hits: new Map() });
  const last = useRef<LiveMap | null>(null);
  const ask = useCallback(async () => {
    try {
      const r = await fetch(`/api/market/live${yard ? `?yard=${encodeURIComponent(yard)}` : ""}`);
      if (!r.ok) throw new Error();
      const j = (await r.json()) as { items: LiveMap; wait?: string[] };
      const was = last.current;
      if (j.wait?.length) { if (!was) throw new Error(); for (const k of Object.keys(was)) if (j.wait.some((y) => k.startsWith(`${y}/`))) j.items[k] = was[k]; }
      last.current = j.items;
      set((o) => {
        const hits = new Map(o.hits);
        if (was) for (const k of new Set([...Object.keys(was), ...Object.keys(j.items)])) if (JSON.stringify(was[k]) !== JSON.stringify(j.items[k])) hits.set(k, Date.now());
        return { map: j.items, at: Date.now(), ok: true, hits };
      });
    } catch { set((o) => ({ ...o, ok: false })); }
  }, [yard]);
  useEffect(() => {
    let t = 0;
    const loop = () => { window.clearInterval(t); if (!document.hidden) { void ask(); t = window.setInterval(ask, EVERY); } };
    loop();
    document.addEventListener("visibilitychange", loop);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", loop); };
  }, [ask]);
  return <Ctx.Provider value={s}>{children}</Ctx.Provider>;
}

/** The listing's figures as they are now: starts with what the page was drawn with, then follows the live answer. */
export function useLive(x: Pick<Listing, "yard" | "id" | "sqft" | "slabs" | "rate" | "sold">) {
  const { map, hits } = useContext(Ctx);
  const k = `${x.yard}/${x.id}`;
  const v = map?.[k];
  return useMemo(() => {
    if (!map) return { sqft: x.sqft, slabs: x.slabs, rate: x.rate, sold: x.sold, hit: 0 };
    return v ? { sqft: v[0], slabs: v[1], rate: v[2], sold: false, hit: hits.get(k) ?? 0 } : { sqft: 0, slabs: 0, rate: x.rate, sold: true, hit: hits.get(k) ?? 0 };
  }, [map, v, hits, k, x.sqft, x.slabs, x.rate, x.sold]);
}
export const useLiveMap = () => useContext(Ctx);

/** A whole number whose digits roll to the new value. */
export function Roll({ n }: { n: number }) {
  const t = Math.round(n).toLocaleString("en-IN");
  return (
    <span className="roll" aria-label={t} role="text">
      {[...t].map((c, i) => /\d/.test(c)
        ? <span key={t.length - i} className="dw" aria-hidden><b>0</b><span className="d" style={{ transform: `translateY(-${(Number(c) * 1.2).toFixed(1)}em)` }}>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <i key={d}>{d}</i>)}</span></span>
        : <span key={t.length - i} aria-hidden>{c}</span>)}
    </span>
  );
}

/** What is free of a listing, in words, following the live stock. */
export function Free({ x, className = "" }: { x: Listing; className?: string }) {
  const l = useLive(x);
  const [hit, setHit] = useState(0);
  useEffect(() => { if (l.hit) setHit(l.hit); }, [l.hit]);
  if (l.sold) return <span className={`font-medium text-neg ${className}`}>Sold out</span>;
  if (x.kind === "block") return <span className={className}>In stock</span>;
  if (l.sqft < 0) return <span className={className}>In stock, ask how much</span>;
  return (
    <span key={hit} data-hit={hit || undefined} className={`live num inline-block whitespace-nowrap ${className}`}>
      <Roll n={l.sqft} /> sq ft{l.slabs > 0 && <span className="text-ink-3"> in <Roll n={l.slabs} /> slab{l.slabs === 1 ? "" : "s"}</span>}
    </span>
  );
}

/** All the sq ft that is free on the marketplace, following every sale. */
export function FreeNow({ start }: { start: number }) {
  const { map } = useContext(Ctx), n = map ? Object.values(map).reduce((a, v) => a + Math.max(0, v[0]), 0) : start;
  return <p className="cond num my-3 text-[2.9rem] 2xl:text-[3.3rem]"><Roll n={n} /> sq ft</p>;
}

/** Says when the stock on the page was last checked. */
export function Checked({ className = "" }: { className?: string }) {
  const { at, ok } = useContext(Ctx);
  const [now, setNow] = useState(0);
  useEffect(() => { setNow(Date.now()); const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  if (!at) return <span className={className}>Checking stock…</span>;
  const s = Math.max(0, Math.round((Math.max(now, at) - at) / 1000));
  return <span className={`inline-flex items-center gap-1.5 ${className}`}><RefreshCw size={13} className={s < 1 ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden />{ok ? (s < 2 ? "Stock checked just now" : `Stock checked ${s} seconds ago`) : "No connection. Showing the last stock we saw."}</span>;
}
