"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { nf } from "@/lib/market/calc";
import type { Listing } from "@/lib/market/types";
import { useLiveMap } from "../live";

const ago = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 5 ? "just now" : s < 60 ? `${s} s ago` : `${Math.round(s / 60)} min ago`; };
/** What moved while the page is open: slabs taken, slabs back, a new lot. Nothing shows until something does. */
export default function Moves({ listings }: { listings: Listing[] }) {
  const { moves } = useLiveMap(), names = useRef(new Map<string, string>()), [now, setNow] = useState(0);
  for (const x of listings) names.current.set(`${x.yard}/${x.id}`, `${x.name} ${x.code}`);
  useEffect(() => { if (!moves.length) return; setNow(Date.now()); const t = window.setInterval(() => setNow(Date.now()), 5000); return () => window.clearInterval(t); }, [moves]);
  const xs = moves.filter((m) => names.current.has(m.k)).slice(0, 3);
  return (
    <ul aria-live="polite" className="space-y-1 text-[0.9rem] text-white/85">
      {xs.map((m) => { const d = Math.abs(m.from - m.to), I = m.kind === "new" ? Plus : m.to < m.from || m.kind === "gone" ? ArrowDown : ArrowUp; return (
        <li key={`${m.k}${m.at}`} className="move-in flex items-center gap-2"><I size={14} className="shrink-0 text-[#7fd6ae]" aria-hidden /><span className="truncate"><b className="font-semibold text-white">{names.current.get(m.k)}</b> {m.kind === "new" ? "just added" : m.kind === "gone" ? "sold out" : `${nf(d)} sq ft ${m.kind === "less" ? "taken" : "added"}`}</span><span className="ml-auto shrink-0 text-white/60">{ago((now || m.at) - m.at)}</span></li>); })}
    </ul>
  );
}
