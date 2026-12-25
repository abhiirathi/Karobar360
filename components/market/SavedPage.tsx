"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Link2 } from "lucide-react";
import { materialLabel, colourLabel } from "@/lib/market/stones";
import { priceText, nf } from "@/lib/market/calc";
import type { Listing } from "@/lib/market/types";
import Card, { sizeOf } from "./Slab";
import Enquire from "./Enquire";
import { useLiveMap } from "./live";
import { useSaved } from "./saved";
import { useWhere } from "./where";

/** The buyer's shortlist: compare, share with a client, and ask every company in one go. */
export default function SavedPage({ listings }: { listings: Listing[] }) {
  const w = useWhere(), here = w.slug ? `${w.home}/board` : "/marketplace/saved", { keys, add, clear } = useSaved(), { map } = useLiveMap();
  const [open, setOpen] = useState(false), [copied, setCopied] = useState(false), [table, setTable] = useState(false), [guest, setGuest] = useState<string[] | null>(null);
  useEffect(() => { const s = new URLSearchParams(window.location.search).get("s"); if (s) setGuest(s.split(",").filter((k) => /^[\w-]+\/[\w-]+$/.test(k)).slice(0, 60)); }, []);
  // On a company's own site every key is its own, also one from before its address changed.
  const show = [...new Set((guest ?? keys).map((k) => (w.slug ? `${w.slug}/${k.split("/")[1]}` : k)))];
  const by = useMemo(() => new Map(listings.map((x) => [`${x.yard}/${x.id}`, x])), [listings]);
  const rows = show.map((k) => by.get(k)).filter((x): x is Listing => !!x), gone = show.length - rows.length;
  const live = rows.filter((x) => !map || map[`${x.yard}/${x.id}`]);
  const share = async () => { const url = `${window.location.origin}${here}?s=${show.join(",")}`; try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2200); } catch { window.location.href = url; } };
  if (!show.length) return <div className="mt-8 max-w-2xl rounded-[20px] bg-surface p-8 sm:p-12"><h2 className="text-[1.4rem] font-semibold tracking-tight">Nothing on it yet</h2><p className="mt-2 text-ink-2">Tap the bookmark on any stone. Your board stays on this device, and you can send it to a client or a colleague as a link.</p><Link href={w.slug ? `${w.home || "/"}#stock` : "/marketplace/stones"} className="btn btn-primary mt-6">See stones in stock</Link></div>;
  return (
    <div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {live.length > 0 && <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>Ask for prices on {live.length === 1 ? "this stone" : `all ${live.length}`}</button>}
        <button type="button" className="btn btn-quiet" onClick={share}>{copied ? <><Check size={16} />Link copied</> : <><Link2 size={16} />Copy link to share</>}</button>
        {rows.length > 1 && <button type="button" className="btn btn-quiet" aria-pressed={table} onClick={() => setTable(!table)}>{table ? "Show pictures" : "Compare"}</button>}
        {guest ? <button type="button" className="btn btn-quiet" onClick={() => { add(guest); setGuest(null); window.history.replaceState(null, "", here); }}>Save to my board</button> : <button type="button" className="mk-link focusable ml-1 text-[0.95rem] text-ink-2" onClick={() => { if (keys.length < 4 || window.confirm("Clear the whole board?")) clear(); }}>Clear</button>}
      </div>
      {guest && <p className="mt-4 text-ink-2">Someone shared this board with you.</p>}
      {gone > 0 && <p className="mt-4 rounded-xl bg-warn-soft px-4 py-2.5">{gone === 1 ? "One stone has" : `${gone} stones have`} sold out or been taken off since {guest ? "this was shared" : "you saved them"}.</p>}
      {table ? (
        <div className="scroll-thin mt-8 overflow-x-auto"><table className="w-full min-w-[46rem] text-left text-[0.97rem]"><thead className="text-[0.86rem] text-ink-3"><tr>{["Stone", "Supplier", "Kind", "Thickness", "Size", "Free now", "Price"].map((h) => <th key={h} scope="col" className="border-b border-surface-3 py-2.5 pr-5 font-medium">{h}</th>)}</tr></thead>
          <tbody className="num">{rows.map((x) => { const v = map?.[`${x.yard}/${x.id}`]; return <tr key={`${x.yard}/${x.id}`} className="border-b border-surface-3"><th scope="row" className="py-3.5 pr-5 font-semibold">{x.name}</th><td className="pr-5">{x.company}</td><td className="pr-5">{colourLabel(x.colour)} {materialLabel(x.material).toLowerCase()}</td><td className="pr-5">{x.thicknessMm ? `${x.thicknessMm} mm` : "Block"}</td><td className="whitespace-nowrap pr-5">{sizeOf(x) || "Ask"}</td><td className="whitespace-nowrap pr-5">{map && !v ? "Sold out" : x.kind === "block" ? "In stock" : (v?.[0] ?? x.sqft) < 0 ? "Ask" : `${nf(v?.[0] ?? x.sqft)} sq ft`}</td><td>{(() => { const p = priceText(x, v?.[2] ?? x.rate); return p ? `${p.main} ${p.unit}` : "Ask"; })()}</td></tr>; })}</tbody></table></div>
      ) : <div className="mt-9 grid gap-x-6 gap-y-11 sm:grid-cols-2 lg:grid-cols-3">{rows.map((x) => <Card key={`${x.yard}/${x.id}`} x={x} />)}</div>}
      <Enquire open={open} onClose={() => setOpen(false)} items={live.map((x) => ({ yard: x.yard, id: x.id, name: x.name, code: x.code, company: x.company }))} />
    </div>
  );
}
