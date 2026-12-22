"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Bookmark } from "lucide-react";
import Link from "next/link";
import type { Listing } from "@/lib/market/types";

// The shortlist lives in this browser: no account needed. "yard/id" keys, newest first; a link can carry it to someone else.
const KEY = "sankhya.market.saved";
type Saved = { keys: string[]; has: (x: Pick<Listing, "yard" | "id">) => boolean; toggle: (x: Pick<Listing, "yard" | "id">) => void; add: (ks: string[]) => void; clear: () => void };
const Ctx = createContext<Saved>({ keys: [], has: () => false, toggle: () => {}, add: () => {}, clear: () => {} });
export const useSaved = () => useContext(Ctx);
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 60) : []; } catch { return []; } };

export function SavedProvider({ children }: { children: React.ReactNode }) {
  const [keys, setKeys] = useState<string[]>([]);
  useEffect(() => { setKeys(read()); const f = (e: StorageEvent) => { if (e.key === KEY) setKeys(read()); }; window.addEventListener("storage", f); return () => window.removeEventListener("storage", f); }, []);
  const put = useCallback((fn: (k: string[]) => string[]) => setKeys((o) => { const n = fn(o).slice(0, 60); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch {} return n; }), []);
  const v = useMemo<Saved>(() => ({
    keys,
    has: (x) => keys.includes(`${x.yard}/${x.id}`),
    toggle: (x) => put((o) => { const k = `${x.yard}/${x.id}`; return o.includes(k) ? o.filter((q) => q !== k) : [k, ...o]; }),
    add: (ks) => put((o) => [...new Set([...ks, ...o])]),
    clear: () => put(() => []),
  }), [keys, put]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

export function SaveButton({ x, label }: { x: Pick<Listing, "yard" | "id" | "name">; label?: boolean }) {
  const s = useSaved(), on = s.has(x);
  const go = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); s.toggle(x); };
  if (label) return <button type="button" onClick={go} aria-pressed={on} className="btn btn-quiet"><Bookmark size={17} fill={on ? "currentColor" : "none"} />{on ? "On your shortlist" : "Add to shortlist"}</button>;
  return (
    <button type="button" onClick={go} aria-pressed={on} aria-label={on ? `Take ${x.name} off your shortlist` : `Add ${x.name} to your shortlist`}
      className={`focusable absolute right-2.5 top-2.5 z-10 grid size-10 place-items-center rounded-full backdrop-blur transition-[transform,background-color] active:scale-90 ${on ? "bg-accent text-accent-ink" : "bg-black/40 text-white hover:bg-black/60"}`}>
      <Bookmark size={17} strokeWidth={2} fill={on ? "currentColor" : "none"} />
    </button>
  );
}

export function SavedLink() {
  const { keys } = useSaved();
  return (
    <Link href="/marketplace/saved" className="focusable inline-flex h-10 items-center gap-2 rounded-full bg-surface px-3.5 text-[0.92rem] font-medium transition-colors hover:bg-surface-2">
      <Bookmark size={16} fill={keys.length ? "currentColor" : "none"} /><span className="max-sm:sr-only">Shortlist</span>{keys.length > 0 && <span key={keys.length} className="num enter">{keys.length}</span>}
    </Link>
  );
}
