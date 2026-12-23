"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { markOf } from "@/lib/market/project";
import type { Listing, LiveMap, OwnStock } from "@/lib/market/types";
import { useWhere } from "./where";

// Live stock on every open page: asks what is free every few seconds while the page is in view, and tells the cards what changed.
// A company looking at its own page is asked for more often, and at once when its dashboard saves in another tab.
const EVERY = 8_000, OWN_EVERY = 3_000;
export const STOCK_CHANNEL = "sankhya-stock";
export type Move = { k: string; from: number; to: number; slabs: number; at: number; kind: "new" | "gone" | "less" | "more" };
type Live = { map: LiveMap | null; at: number; ok: boolean; hits: Map<string, number>; own?: OwnStock; on?: boolean; moves: Move[] };
const NONE: Live = { map: null, at: 0, ok: true, hits: new Map(), moves: [] };
const Ctx = createContext<Live>(NONE);

export function LiveStock({ children, yard, own }: { children: React.ReactNode; yard?: string; /** its own company is looking */ own?: boolean }) {
  const [s, set] = useState<Live>(NONE);
  const last = useRef<LiveMap | null>(null), { slug, main } = useWhere(), again = useRef(false);
  const ask = useCallback(async () => {
    try {
      const r = await fetch(`/api/market/live${yard ? `?yard=${encodeURIComponent(yard)}${own ? "&own=1" : ""}` : ""}`);
      // On a company's site the owner's pass has run out: fetch a new one from the main site, which knows if they are still signed in.
      const renew = () => { if (!slug || !main || again.current) return false; again.current = true; window.location.replace(`${main}/marketplace/pass?to=${slug}&p=${encodeURIComponent(window.location.pathname + window.location.search)}`); return true; };
      if (r.status === 404 && renew()) return;
      if (!r.ok) throw new Error();
      const j = (await r.json()) as { items: LiveMap; wait?: string[]; own?: OwnStock; on?: boolean };
      if (own && !j.own && renew()) return;
      const was = last.current;
      if (j.wait?.length) { if (!was) throw new Error(); for (const k of Object.keys(was)) if (j.wait.some((y) => k.startsWith(`${y}/`))) j.items[k] = was[k]; }
      last.current = j.items;
      set((o) => {
        const hits = new Map(o.hits), at = Date.now(), moves: Move[] = [];
        if (was) for (const k of new Set([...Object.keys(was), ...Object.keys(j.items)])) {
          const a = was[k], b = j.items[k];
          if (a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]) continue;
          hits.set(k, at);
          const from = Math.max(0, a?.[0] ?? 0), to = Math.max(0, b?.[0] ?? 0);
          if (!a || !b || from !== to) moves.push({ k, from, to, slabs: Math.abs(Math.max(0, b?.[1] ?? 0) - Math.max(0, a?.[1] ?? 0)), at, kind: !a ? "new" : !b ? "gone" : to < from ? "less" : "more" });
        }
        return { map: j.items, at, ok: true, hits, own: j.own ?? o.own, on: j.on ?? o.on, moves: [...moves, ...o.moves].slice(0, 6) };
      });
    } catch { set((o) => ({ ...o, ok: false })); }
  }, [yard, own, slug, main]);
  useEffect(() => {
    let t = 0;
    const loop = () => { window.clearInterval(t); if (!document.hidden) { void ask(); t = window.setInterval(ask, own ? OWN_EVERY : EVERY); } };
    loop();
    document.addEventListener("visibilitychange", loop);
    let ch: BroadcastChannel | null = null;
    if (own) try { ch = new BroadcastChannel(STOCK_CHANNEL); ch.onmessage = () => void ask(); } catch {}
    return () => { ch?.close(); window.clearInterval(t); document.removeEventListener("visibilitychange", loop); };
  }, [ask, own]);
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

/**
 * Keeps a list drawn by the server in step with the stock: when a stone is added, or its photos, name or finish change,
 * the page is drawn again in place. One that sold stays a few seconds, marked sold out, and then leaves.
 */
export function useFollow(listings: Listing[], yard?: string, /** this list is only some of the stock: new stones elsewhere are not its business */ part?: boolean) {
  const { map } = useContext(Ctx), router = useRouter(), asked = useRef("");
  // In words, so that the wait below is not started again by every answer that says the same.
  const [soon, late] = useMemo(() => {
    if (!map) return ["", ""];
    const have = new Map(listings.map((x) => [`${x.yard}/${x.id}`, markOf(x)])), now = Object.keys(map).filter((k) => !yard || k.startsWith(`${yard}/`));
    const added = part ? [] : now.filter((k) => !have.has(k)), other = now.filter((k) => have.has(k) && map[k][3] !== have.get(k)), gone = [...have.keys()].filter((k) => !map[k]);
    return [[...added, ...other.map((k) => k + map[k][3])].sort().join(), gone.sort().join()];
  }, [map, listings, yard, part]);
  useEffect(() => {
    // Asked once for each difference: an answer that still differs waits for the next change instead of asking for ever.
    const key = `${soon}|${late}`;
    if (key === "|" || key === asked.current) return;
    const t = window.setTimeout(() => { asked.current = key; router.refresh(); }, soon ? 150 : 6000);
    return () => window.clearTimeout(t);
  }, [soon, late, router]);
}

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
