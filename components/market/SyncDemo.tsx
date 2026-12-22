"use client";
import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { texUrl } from "@/lib/market/stones";
import { Roll } from "./live";

const N = 12, EACH = 58;
/** An example that works: bill slabs on the left, and the listing on the right follows. */
export default function SyncDemo() {
  const [left, setLeft] = useState(N), [pick, setPick] = useState(3), [note, setNote] = useState("");
  const n = Math.min(pick, left);
  const sell = () => { setLeft(left - n); setNote(left - n ? `${n} slab${n === 1 ? "" : "s"} billed. The listing dropped by ${n * EACH} sq ft.` : "The last slabs are billed. The listing says sold out."); };
  return (
    <div className="grid gap-px overflow-hidden rounded-[3px] bg-surface-3 md:grid-cols-2">
      <div className="flex flex-col bg-surface p-6 sm:p-8">
        <h3 className="text-[1.15rem] font-semibold">The company bills a sale in SankhyaOS</h3>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 text-[0.95rem]">
          <div><dt className="text-ink-3">Lot</dt><dd className="mt-0.5 font-medium">L-204, Udaipur Green</dd></div>
          <div><dt className="text-ink-3">Free in the yard</dt><dd className="num mt-0.5 font-medium"><Roll n={left} /> slabs</dd></div>
          <div className="col-span-2"><dt className="text-ink-3">Slabs on this invoice</dt>
            <dd className="mt-2 flex gap-1.5">{[1, 2, 3, 4, 5].map((k) => <button key={k} type="button" className="chip focusable num !px-4" data-on={pick === k} aria-pressed={pick === k} disabled={!left} onClick={() => setPick(k)}>{k}</button>)}</dd></div>
        </dl>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-8">
          {left > 0 ? <button type="button" className="btn btn-primary" onClick={sell}>Save the invoice</button> : <button type="button" className="btn btn-quiet" onClick={() => { setLeft(N); setNote(""); }}><RotateCcw size={16} />Start again</button>}
          <span className="text-[0.9rem] text-ink-2" aria-live="polite">{note}</span>
        </div>
      </div>
      <div className="bg-surface p-6 sm:p-8">
        <h3 className="text-[1.15rem] font-semibold">Buyers see it here</h3>
        <div className="relative mt-5 h-52 [perspective:900px] sm:h-60" aria-hidden>
          {Array.from({ length: N }, (_, i) => (
            <div key={i} className="stackslab" data-gone={i >= left} style={{ backgroundImage: `url(${texUrl("udaipur", true)})`, transform: `translateY(${(N - i) * 8}px) scale(${1 - (N - i) * 0.009})`, zIndex: i, filter: `brightness(${1 - Math.min(N - 1 - i, 9) * 0.028})`, transitionDelay: i >= left ? `${(N - i) * 50}ms` : "0ms" }} />
          ))}
        </div>
        <div className="mt-5 flex items-baseline justify-between gap-4"><span className="text-[1.08rem] font-semibold tracking-tight">Udaipur Green</span><span className="num text-[0.95rem] text-ink-2">18 mm, polished</span></div>
        <p className="mt-1 text-[1rem]">{left ? <span key={left} className="live num inline-block" data-hit={left < N || undefined}><Roll n={left * EACH} /> sq ft <span className="text-ink-3">in <Roll n={left} /> slabs</span></span> : <span className="font-medium text-neg">Sold out</span>}</p>
      </div>
    </div>
  );
}
