"use client";
import { useEffect, useMemo, useState } from "react";
import { Bath, Check, ChefHat, Copy, Footprints, PanelTop, Plus, Square, Trash2 } from "lucide-react";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { nf, numText, priceText, stoneKg, stoneNeed } from "@/lib/market/calc";
import { COLOURS, texUrl } from "@/lib/market/stones";
import type { Listing } from "@/lib/market/types";
import { useLiveMap } from "./live";
import { Pic } from "./Slab";
import Enquire from "./Enquire";

// A job, surface by surface. Kept in this browser only.
type Item = { id: string; name: string; l: string; w: string; n: string; waste: number; colour: string; pick: string };
const KEY = "sankhya.market.plan";
const PRESETS = [
  { name: "Floor", icon: Square, l: "14", w: "12", n: "1", waste: 8 }, { name: "Kitchen counter", icon: ChefHat, l: "10", w: "2", n: "1", waste: 12 }, { name: "Bathroom walls", icon: Bath, l: "8", w: "7", n: "3", waste: 12 },
  { name: "Stairs", icon: Footprints, l: "4", w: "1.5", n: "16", waste: 12 }, { name: "Feature wall", icon: PanelTop, l: "12", w: "9", n: "1", waste: 20 },
];
const uid = () => Math.random().toString(36).slice(2, 9);
const areaOf = (i: Item) => (Number(i.l) || 0) * (Number(i.w) || 0) * (Number(i.n) || 0);

export default function Planner({ listings }: { listings: Listing[] }) {
  const [items, setItems] = useState<Item[] | null>(null), [ask, setAsk] = useState(false), [copied, setCopied] = useState(false), { map } = useLiveMap();
  useEffect(() => { let v: Item[] = []; try { const x = JSON.parse(localStorage.getItem(KEY) ?? "[]"); if (Array.isArray(x)) v = x.filter((i) => i && typeof i.id === "string").slice(0, 30); } catch {} setItems(v.length ? v : [{ id: uid(), colour: "", pick: "", name: "Living room floor", l: "14", w: "12", n: "1", waste: 8 }]); }, []);
  const save = (f: (o: Item[]) => Item[]) => setItems((o) => { const n = f(o ?? []); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch {} return n; });
  const set = (id: string, p: Partial<Item>) => save((o) => o.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const free = (x: Listing) => (map ? map[`${x.yard}/${x.id}`]?.[0] ?? 0 : x.sqft), rate = (x: Listing) => (map ? map[`${x.yard}/${x.id}`]?.[2] ?? 0 : x.rate);
  const by = useMemo(() => new Map(listings.map((x) => [`${x.yard}/${x.id}`, x])), [listings]);
  const has = useMemo(() => new Set(listings.map((x) => x.colour)), [listings]);

  const rows = (items ?? []).map((i) => {
    const need = stoneNeed({ area: areaOf(i), waste: i.waste, slabSqft: 58 }), picked = by.get(i.pick);
    // Lots that cover this surface alone, tightest first, so a small job does not break a big lot.
    const fits = listings.filter((x) => need.buy > 0 && (!i.colour || x.colour === i.colour) && free(x) >= need.buy).sort((a, b) => free(a) - free(b)).slice(0, 4);
    return { i, need, picked, short: !!picked && free(picked) >= 0 && free(picked) < need.buy, fits: picked && !fits.includes(picked) ? [picked, ...fits.slice(0, 3)] : fits };
  });
  const buy = rows.reduce((a, r) => a + r.need.buy, 0), kg = rows.reduce((a, r) => a + stoneKg(r.need.buy, r.picked?.thicknessMm || 18), 0);
  const chosen = rows.filter((r) => r.picked), priced = chosen.filter((r) => rate(r.picked!) > 0), money = priced.reduce((a, r) => a + r.need.buy * rate(r.picked!), 0);
  // One line per lot, however many surfaces use it.
  const asks = [...chosen.reduce((m, r) => { const k = r.i.pick, o = m.get(k); m.set(k, { x: r.picked!, sqft: (o?.sqft ?? 0) + r.need.buy }); return m; }, new Map<string, { x: Listing; sqft: number }>()).values()];
  const over = asks.filter((a) => free(a.x) >= 0 && free(a.x) < a.sqft);
  const text = () => [`Stone plan: ${nf(buy)} sq ft, about ${nf(kg)} kg`, ...rows.map((r) => `${r.i.name || "Surface"}: ${nf(areaOf(r.i))} sq ft to cover, buy ${nf(r.need.buy)} sq ft${r.picked ? `, ${r.picked.name} from ${r.picked.company} (${r.picked.code})` : ""}`), ...(money > 0 ? [`Stone at list prices: about ₹${nf(money)} before GST and delivery`] : [])].join("\n");
  const copy = async () => { try { await navigator.clipboard.writeText(text()); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch {} };
  if (!items) return <div className="mt-8 h-72" />;

  return (
    <div className="mt-7 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div>
        <ul className="space-y-4">{rows.map(({ i, need, short, fits }) => (
          <li key={i.id} className="mk-panel p-4 sm:p-6">
            <div className="flex items-center gap-3"><input aria-label="Name of this surface" value={i.name} onChange={(e) => set(i.id, { name: e.target.value.slice(0, 60) })} className="focusable min-w-0 flex-1 rounded-md bg-transparent text-[1.2rem] font-semibold tracking-tight outline-offset-4" /><button type="button" aria-label={`Remove ${i.name}`} onClick={() => save((o) => o.filter((x) => x.id !== i.id))} className="focusable grid size-10 place-items-center rounded-full text-ink-3 hover:bg-neg-soft hover:text-neg"><Trash2 size={17} /></button></div>
            <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-[6rem_6rem_6rem_minmax(0,1fr)_minmax(0,1fr)]">
              {([["l", "Length, ft"], ["w", "Width, ft"], ["n", "How many"]] as const).map(([k, l]) => <label key={k} className="block"><span className="mb-1 block text-[0.84rem] text-ink-2">{l}</span><input className="field num" inputMode="decimal" value={i[k]} onChange={(e) => set(i.id, { [k]: numText(e.target.value) })} /></label>)}
              <label className="col-span-3 block sm:col-span-1"><span className="mb-1 block text-[0.84rem] text-ink-2">Cutting loss</span><select className="field" value={i.waste} onChange={(e) => set(i.id, { waste: Number(e.target.value) })}><option value={8}>Simple floor, 8%</option><option value={12}>Many cuts, 12%</option><option value={20}>Book-matched, 20%</option></select></label>
              <label className="col-span-3 block sm:col-span-1"><span className="mb-1 block text-[0.84rem] text-ink-2">Colour</span><select className="field" value={i.colour} onChange={(e) => set(i.id, { colour: e.target.value, pick: "" })}><option value="">Any</option>{COLOURS.filter((c) => has.has(c.key)).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
            </div>
            <p className="num mt-4 text-[0.98rem]">{nf(areaOf(i))} sq ft to cover. <b className="font-semibold">Buy {nf(need.buy)} sq ft</b>, about {need.slabs} {need.slabs === 1 ? "slab" : "slabs"}.</p>
            {short && <p className="mt-2 rounded-xl bg-warn-soft px-4 py-2 text-[0.92rem]">The lot you picked no longer has this much. Pick another, or ask the supplier to match two lots.</p>}
            {fits.length ? <div role="group" aria-label={`Stone for ${i.name}`} className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">{fits.map((x) => { const k = `${x.yard}/${x.id}`, on = i.pick === k, p = priceText(x, rate(x)); return (
              <button key={k} type="button" aria-pressed={on} onClick={() => set(i.id, { pick: on ? "" : k })} className="focusable rounded-[3px] text-left"><span className={`slabpic block aspect-[8/5] ${on ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : ""}`}><Pic src={x.photos[0] ?? texUrl(x.tex)} alt="" sizes="220px" />{on && <span className="absolute right-2 top-2 z-10 grid size-7 place-items-center rounded-full bg-accent text-accent-ink"><Check size={16} /></span>}</span>
                <span className="mt-2 block truncate text-[0.94rem] font-semibold">{x.name}</span><span className="num block truncate text-[0.84rem] text-ink-2">{free(x) < 0 ? "Ask how much" : `${nf(free(x))} sq ft free`}{p ? `, ${p.main} ${p.unit}` : ""}</span><span className="block truncate text-[0.82rem] text-ink-3">{x.sample ? "Sample stock" : x.company}</span></button>); })}</div>
              : need.buy > 0 && <p className="mt-3 text-[0.94rem] text-ink-2">No single lot has this much{i.colour ? " in this colour" : ""} today. Get quotes, and suppliers can match two lots of one block.</p>}
          </li>))}</ul>
        <div className="mt-4 flex flex-wrap items-center gap-2"><Plus size={18} className="text-ink-2" aria-hidden /><span className="mr-1 text-[0.95rem] text-ink-2">Add</span>{PRESETS.map((p) => <button key={p.name} type="button" className="btn btn-quiet btn-sm !bg-surface" onClick={() => save((o) => [...o, { id: uid(), colour: "", pick: "", name: p.name, l: p.l, w: p.w, n: p.n, waste: p.waste }].slice(0, 30))}><p.icon size={15} />{p.name}</button>)}</div>
      </div>

      <aside className="mk-marble rounded-[18px] p-6 xl:sticky xl:top-5" aria-label="The whole job">
        <p className="text-white/85">Stone to buy</p><p className="cond num mt-1 text-[3.6rem]" aria-live="polite">{nf(buy)} sq ft</p>
        <dl className="num mt-5 space-y-2.5 text-[0.98rem]"><div className="flex justify-between gap-4"><dt className="text-white/80">Weight to move</dt><dd className="font-semibold">{kg >= 1000 ? `${(kg / 1000).toFixed(1)} tonnes` : `${nf(kg)} kg`}</dd></div><div className="flex justify-between gap-4"><dt className="text-white/80">Stone picked</dt><dd className="font-semibold">{chosen.length} of {rows.length}</dd></div>{money > 0 && <div className="flex justify-between gap-4"><dt className="text-white/80">At list prices{priced.length < rows.length ? `, ${priced.length} of ${rows.length}` : ""}</dt><dd className="font-semibold">₹{nf(money)}</dd></div>}</dl>
        {over.length > 0 && <p className="mt-4 rounded-xl bg-black/35 px-3.5 py-2.5 text-[0.9rem]">{over.map((a) => a.x.name).join(", ")}: your surfaces together need more than this lot has.</p>}
        <div className="mt-6 grid gap-2">
          <button type="button" disabled={!asks.length} onClick={() => setAsk(true)} className="btn justify-center bg-white text-[#0d4a36] hover:bg-white/90 disabled:opacity-50">{asks.length ? "Ask for prices on this plan" : "Pick a stone to ask"}</button>
          <div className="grid grid-cols-2 gap-2"><button type="button" onClick={copy} className="btn justify-center bg-white/15 text-white hover:bg-white/25">{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Copied" : "Copy"}</button><a className="btn justify-center bg-white/15 text-white hover:bg-white/25" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(text())}`}><WhatsAppIcon size={16} />Share</a></div>
        </div>
        <p className="mt-4 text-[0.84rem] text-white/75">An estimate at 18 mm unless the lot says otherwise. Measure on site before you order.</p>
      </aside>
      <Enquire open={ask} onClose={() => setAsk(false)} items={asks.map((a) => ({ yard: a.x.yard, id: a.x.id, name: a.x.name, code: a.x.code, company: a.x.company, sqft: a.sqft }))} />
    </div>
  );
}
