"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Camera, Search, SlidersHorizontal, X, LayoutGrid, Rows3 } from "lucide-react";
import { COLOURS, MATERIALS, USES, colourLabel, materialLabel, texUrl } from "@/lib/market/stones";
import { nf, numText } from "@/lib/market/calc";
import type { Listing } from "@/lib/market/types";
import type { Match } from "@/lib/stone/photomatch";
import { EMPTY, LISTS, toQuery, type Filters as F } from "@/lib/market/filters";
import Card, { StockRow } from "./Slab";
import { Checked, useFollow, useLiveMap } from "./live";
import { PICK } from "./store/StockLink";
import { matchPhoto } from "./byphoto";
import { find } from "@/lib/market/search";

const PAGE = 24;

/** Every listing, searched and filtered in the browser so results change as you type. */
export default function Explore({ listings, start, fixedCompany, part, head }: { listings: Listing[]; start: F; fixedCompany?: boolean; /** only some of the stock is in `listings` */ part?: boolean; /** a heading that says what is listed */ head?: boolean }) {
  const [f, setF] = useState<F>(start), [more, setMore] = useState(PAGE), [sheet, setSheet] = useState(false), [board, setBoard] = useState(false);
  useEffect(() => { try { setBoard(localStorage.getItem("sankhya.market.view") === "board"); } catch {} }, []);
  const view = (b: boolean) => { setBoard(b); try { localStorage.setItem("sankhya.market.view", b ? "board" : "pictures"); } catch {} };
  const [photo, setPhoto] = useState<{ url: string; hits: Map<string, { score: number; match: Match }> | null; done: number; all: number } | null>(null);
  const file = useRef<HTMLInputElement>(null), asked = useRef(false);
  const { map } = useLiveMap();
  useFollow(listings, fixedCompany ? start.company || listings[0]?.yard : undefined, part);
  // Stones that came in while the page was open drop into place; the ones it was drawn with do not.
  const first = useRef<Set<string> | null>(null);
  first.current ??= new Set(listings.map((x) => `${x.yard}/${x.id}`));
  const fresh = (x: Listing) => !first.current!.has(`${x.yard}/${x.id}`);
  // The company page's menu and rack filter this list in place.
  useEffect(() => {
    if (!fixedCompany) return;
    const pick = (e: Event) => { setPhoto(null); setMore(PAGE); setF((o) => ({ ...EMPTY, company: o.company, ...(e as CustomEvent<Partial<F>>).detail })); };
    window.addEventListener(PICK, pick);
    return () => window.removeEventListener(PICK, pick);
  }, [fixedCompany]);
  const set = (p: Partial<F>) => { setF((o) => ({ ...o, ...p })); setMore(PAGE); };
  const flip = (k: (typeof LISTS)[number], v: string) => set({ [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });
  useEffect(() => { const q = toQuery(fixedCompany ? { ...f, company: "" } : f); window.history.replaceState(window.history.state, "", `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`); }, [f, fixedCompany]);

  const search = async (x: File) => {
    const url = URL.createObjectURL(x);
    setPhoto({ url, hits: null, done: 0, all: 0 }); setSheet(false);
    try { const hits = await matchPhoto(x, listings, (done, all) => setPhoto((o) => (o?.url === url ? { ...o, done, all } : o))); setPhoto((o) => (o?.url === url ? { ...o, hits } : o)); }
    catch { setPhoto(null); }
  };
  // "Search by photo" on the home page lands here and opens the picker's own button in view.
  useEffect(() => { if (!asked.current && new URLSearchParams(window.location.search).has("photo")) { asked.current = true; file.current?.focus(); } }, []);

  const free = (x: Listing) => (map ? map[`${x.yard}/${x.id}`]?.[0] ?? 0 : x.sqft);
  const opts = useMemo(() => {
    const count = (get: (x: Listing) => string) => { const m = new Map<string, number>(); for (const x of listings) { const k = get(x); if (k) m.set(k, (m.get(k) ?? 0) + 1); } return m; };
    return { material: count((x) => x.material), colour: count((x) => x.colour), mm: count((x) => (x.thicknessMm ? String(x.thicknessMm) : "")), finish: count((x) => x.finish), city: count((x) => x.city), company: new Map(listings.map((x) => [x.yard, x.company])), blocks: listings.filter((x) => x.kind === "block").length, priced: listings.some((x) => x.kind === "slab" && x.rate > 0), imported: listings.some((x) => x.imported) && listings.some((x) => !x.imported) };
  }, [listings]);

  const words = useMemo(() => find(f.q, listings), [f.q, listings]);
  const rows = useMemo(() => {
    const use = USES.find((u) => u.key === f.use);
    const out = listings.filter((x) => {
      if (f.kind && x.kind !== f.kind) return false;
      if (f.material.length && !f.material.includes(x.material)) return false;
      if (f.colour.length && !f.colour.includes(x.colour)) return false;
      if (f.mm.length && !f.mm.includes(String(x.thicknessMm))) return false;
      if (f.finish.length && !f.finish.includes(x.finish)) return false;
      if (f.city.length && !f.city.includes(x.city)) return false;
      if (f.company && x.yard !== f.company) return false;
      if (f.from && x.imported !== (f.from === "imported")) return false;
      if (use && !use.ok.includes(x.material)) return false;
      if (Number(f.max) && !(x.kind === "slab" && x.rate > 0 && x.rate <= Number(f.max))) return false;
      if (Number(f.area) && !(x.kind === "slab" && x.sqft >= Number(f.area))) return false;
      if (photo?.hits && !photo.hits.has(`${x.yard}/${x.id}`)) return false;
      return words.hit(x);
    });
    if (photo?.hits) return out.sort((a, b) => photo.hits!.get(`${b.yard}/${b.id}`)!.score - photo.hits!.get(`${a.yard}/${a.id}`)!.score);
    if (f.sort === "low") return out.sort((a, b) => (a.kind === "slab" && a.rate || 1e9) - (b.kind === "slab" && b.rate || 1e9));
    if (f.sort === "high") return out.sort((a, b) => (b.kind === "slab" ? b.rate : 0) - (a.kind === "slab" ? a.rate : 0));
    if (f.sort === "most") return out.sort((a, b) => b.sqft - a.sqft);
    return out.sort((a, b) => Number(!!a.sample) - Number(!!b.sample) || (fixedCompany ? Number(b.top) - Number(a.top) : 0) || Number(a.kind === "block") - Number(b.kind === "block") || Number(!!b.photos.length) - Number(!!a.photos.length) || b.at.localeCompare(a.at));
  }, [listings, f, words, photo?.hits, fixedCompany]);

  const chips: { t: string; off: () => void }[] = [
    ...f.material.map((v) => ({ t: materialLabel(v), off: () => flip("material", v) })), ...f.colour.map((v) => ({ t: colourLabel(v), off: () => flip("colour", v) })),
    ...f.mm.map((v) => ({ t: `${v} mm`, off: () => flip("mm", v) })), ...f.finish.map((v) => ({ t: v, off: () => flip("finish", v) })), ...f.city.map((v) => ({ t: v, off: () => flip("city", v) })),
    ...(f.kind ? [{ t: f.kind === "block" ? "Blocks" : "Slabs", off: () => set({ kind: "" }) }] : []), ...(f.use ? [{ t: USES.find((u) => u.key === f.use)?.label ?? f.use, off: () => set({ use: "" }) }] : []),
    ...(f.from ? [{ t: f.from === "imported" ? "Imported" : "Indian", off: () => set({ from: "" }) }] : []), ...(f.company && !fixedCompany ? [{ t: opts.company.get(f.company) ?? f.company, off: () => set({ company: "" }) }] : []),
    ...(Number(f.max) ? [{ t: `Up to ₹${nf(Number(f.max))}`, off: () => set({ max: "" }) }] : []), ...(Number(f.area) ? [{ t: `${nf(Number(f.area))} sq ft or more`, off: () => set({ area: "" }) }] : []),
  ];
  const clear = () => { setF({ ...EMPTY, sort: f.sort, company: fixedCompany ? f.company : "" }); setPhoto(null); };
  const checks = ({ k, title, label }: { k: (typeof LISTS)[number]; title: string; label: (v: string) => string }) => {
    const xs = [...opts[k as "material"]].sort((a, b) => (k === "mm" ? Number(a[0]) - Number(b[0]) : b[1] - a[1]));
    return xs.length > 1 ? <fieldset><legend className="mb-1.5 font-semibold">{title}</legend>{xs.slice(0, 14).map(([v, n]) => <label key={v} className="mk-check"><input type="checkbox" checked={f[k].includes(v)} onChange={() => flip(k, v)} /><span className="flex-1">{label(v)}</span><span className="num text-ink-3">{n}</span></label>)}</fieldset> : null;
  };

  const filters = (
    <div className="space-y-7 text-[0.95rem]">
      {opts.blocks > 0 && <div role="group" aria-label="Slabs or blocks" className="flex gap-1.5">{[["", "All"], ["slab", "Slabs"], ["block", "Blocks"]].map(([k, l]) => <button key={k} type="button" className="chip focusable" data-on={f.kind === k} aria-pressed={f.kind === k} onClick={() => set({ kind: k })}>{l}</button>)}</div>}
      <fieldset><legend className="mb-2.5 font-semibold">Colour</legend>
        <div className="grid grid-cols-5 gap-x-2 gap-y-3">{COLOURS.filter((c) => opts.colour.has(c.key)).map((c) => (
          <button key={c.key} type="button" aria-pressed={f.colour.includes(c.key)} onClick={() => flip("colour", c.key)} className="focusable group rounded-[3px] text-center text-[0.8rem] text-ink-2">
            <span className={`block h-9 rounded-[2px] bg-cover bg-center transition-shadow ${f.colour.includes(c.key) ? "ring-2 ring-accent ring-offset-2 ring-offset-ground" : ""}`} style={{ backgroundImage: `url(${texUrl(c.tex, true)})` }} /><span className={`mt-1.5 block ${f.colour.includes(c.key) ? "font-semibold text-ink" : ""}`}>{c.label}</span>
          </button>))}</div>
      </fieldset>
      <fieldset><legend className="mb-2 font-semibold">Where it will go</legend><div className="flex flex-wrap gap-1.5">{USES.map((u) => <button key={u.key} type="button" className="chip focusable" data-on={f.use === u.key} aria-pressed={f.use === u.key} onClick={() => set({ use: f.use === u.key ? "" : u.key })}>{u.label}</button>)}</div></fieldset>
      {checks({ k: "material", title: "Stone", label: materialLabel })}
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="mb-1 block font-semibold">Area you need</span><span className="relative block"><input className="field num pr-14" inputMode="decimal" value={f.area} onChange={(e) => set({ area: numText(e.target.value) })} placeholder="0" /><span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.85rem] text-ink-3">sq ft</span></span></label>
        {opts.priced && <label className="block"><span className="mb-1 block font-semibold">Top price</span><span className="relative block"><input className="field num pl-7" inputMode="decimal" value={f.max} onChange={(e) => set({ max: numText(e.target.value) })} placeholder="Any" /><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">₹</span></span></label>}
      </div>
      {Number(f.max) > 0 && <p className="-mt-4 text-[0.84rem] text-ink-3">Stones without a listed price are left out.</p>}
      {checks({ k: "mm", title: "Thickness", label: (v) => `${v} mm` })}
      {checks({ k: "finish", title: "Finish", label: (v) => v })}
      {opts.imported && <fieldset><legend className="mb-2 font-semibold">Origin</legend><div className="flex gap-1.5">{[["indian", "Indian"], ["imported", "Imported"]].map(([k, l]) => <button key={k} type="button" className="chip focusable" data-on={f.from === k} aria-pressed={f.from === k} onClick={() => set({ from: f.from === k ? "" : k })}>{l}</button>)}</div></fieldset>}
      {checks({ k: "city", title: "City", label: (v) => v })}
      {!fixedCompany && opts.company.size > 1 && <label className="block"><span className="mb-1 block font-semibold">Supplier</span><select className="field" value={f.company} onChange={(e) => set({ company: e.target.value })}><option value="">Every supplier</option>{[...opts.company].map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>}
    </div>
  );

  return (
    <div>
      {head && <h1 className="cond mb-6 text-[2.8rem] sm:text-[4rem]">{f.kind === "slab" ? "Slabs in stock" : f.kind === "block" ? "Blocks in stock" : "Stone in stock"}</h1>}
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-72"><span className="sr-only">Search stones</span><Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" /><input type="search" className="field !rounded-full !py-3 !pl-11" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder={fixedCompany ? "Name, colour or lot number" : "Name, colour, city or lot number"} /></label>
        <label className="btn btn-quiet focus-within:outline-2 focus-within:outline-accent"><Camera size={17} />Search by photo<input ref={file} type="file" accept="image/*" className="sr-only" onChange={(e) => { const x = e.target.files?.[0]; if (x) void search(x); e.target.value = ""; }} /></label>
        <button type="button" className="btn btn-quiet xl:hidden" onClick={() => setSheet(true)}><SlidersHorizontal size={17} />Filters{chips.length ? ` (${chips.length})` : ""}</button>
      </div>

      {photo && (
        <div className="mt-4 flex items-center gap-4 rounded-2xl bg-surface p-3 pr-4">
          <img src={photo.url} alt="Your photo" className="h-16 w-20 rounded-[3px] object-cover" />
          <p className="min-w-0 flex-1 text-[0.98rem]" aria-live="polite">{photo.hits ? (rows.length && [...photo.hits.values()].every((h) => h.match === "none") ? <><b className="font-semibold">Nothing in stock is a close match.</b> These are nearest in colour. A straight, close photo of the stone alone works best.</> : rows.length ? <><b className="font-semibold">{rows.length} stone{rows.length === 1 ? " looks" : "s look"} like your photo.</b> The closest come first.</> : <><b className="font-semibold">Nothing in stock looks like this.</b> Try a straight, close photo of the stone alone.</>) : `Comparing with stock photos${photo.all ? `, ${photo.done} of ${photo.all}` : ""}…`}</p>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setPhoto(null)}>Remove photo</button>
        </div>
      )}

      <div className="mt-8 grid gap-10 xl:grid-cols-[16.5rem_minmax(0,1fr)] xl:gap-10">
        <aside className="scroll-thin mk-panel hidden self-start p-5 xl:sticky xl:top-5 xl:block xl:max-h-[calc(100dvh-2.5rem)] xl:overflow-y-auto" aria-label="Filters">{filters}</aside>
        <div>
          <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
            <p className="text-[1.05rem]" aria-live="polite"><b className="num font-semibold">{nf(rows.length)}</b> {rows.length === 1 ? "stone" : "stones"} in stock</p>
            <Checked className="text-[0.86rem] text-ink-3" />
            <div role="group" aria-label="Show as" className="ml-auto flex rounded-full bg-surface p-1">{([[false, LayoutGrid, "Pictures"], [true, Rows3, "Board"]] as const).map(([b, I, l]) => <button key={l} type="button" aria-pressed={board === b} onClick={() => view(b)} className={`focusable flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[0.88rem] ${board === b ? "bg-accent text-accent-ink" : "text-ink-2"}`}><I size={15} />{l}</button>)}</div>
            {!photo?.hits && <label className=" flex items-center gap-2 text-[0.92rem] text-ink-2">Sort <select className="field !w-auto !py-2" value={f.sort} onChange={(e) => set({ sort: e.target.value })}><option value="">Newest with photos</option><option value="most">Most in stock</option>{opts.priced && <><option value="low">Price, low to high</option><option value="high">Price, high to low</option></>}</select></label>}
          </div>
          {words.as && <p className="mb-5 text-ink-2" role="status">No “{f.q.trim()}” in stock. Showing <b className="font-semibold text-ink">{words.as}</b>.</p>}
          {chips.length > 0 && <div className="mb-6 flex flex-wrap items-center gap-1.5">{chips.map((c) => <button key={c.t} type="button" onClick={c.off} className="focusable inline-flex items-center gap-1.5 rounded-full bg-accent-soft py-1.5 pl-3.5 pr-2.5 text-[0.88rem] font-medium" aria-label={`Remove ${c.t}`}>{c.t}<X size={14} /></button>)}<button type="button" onClick={clear} className="mk-link focusable ml-1 text-[0.9rem] font-medium text-accent">Clear all</button></div>}
          {rows.length ? (
            board ? <ul className="mk-panel divide-y divide-surface-2 overflow-hidden">{rows.slice(0, more).map((x) => <StockRow key={`${x.yard}/${x.id}`} x={x} company={!fixedCompany} fresh={fresh(x)} />)}</ul> : (
            <div className="grid gap-x-5 gap-y-9 sm:grid-cols-2 min-[1500px]:grid-cols-3">
              {rows.slice(0, more).map((x, i) => <Card key={`${x.yard}/${x.id}`} x={x} eager={i < 3} company={!fixedCompany} fresh={fresh(x)} />)}
            </div>
            )
          ) : (
            <div className="rounded-[20px] bg-surface p-8 sm:p-12">
              <h2 className="text-[1.4rem] font-semibold tracking-tight">{listings.length ? "No stone fits all of that" : "No stock listed yet"}</h2>
              <p className="mt-2 max-w-[52ch] text-ink-2">{listings.length ? fixedCompany ? "Take off a filter to see the rest of our stock." : "Take off a filter, or get quotes and let suppliers with matching stock come to you." : "Suppliers are setting up. Get quotes and we will find it for you."}</p>
              <div className="mt-6 flex flex-wrap gap-2">{listings.length > 0 && <button type="button" className="btn btn-primary" onClick={clear}>Clear filters</button>}{!fixedCompany && <Link href={`/marketplace/requirement${f.q ? `?stone=${encodeURIComponent(f.q)}` : ""}`} className="btn btn-quiet">Get quotes</Link>}</div>
            </div>
          )}
          {rows.length > more && <div className="mt-12 text-center"><button type="button" className="btn btn-quiet" onClick={() => setMore(more + PAGE)}>Show {Math.min(PAGE, rows.length - more)} more</button></div>}
          <span className="sr-only">{rows.reduce((a, x) => a + (free(x) > 0 ? 1 : 0), 0)} with stock</span>
        </div>
      </div>

      {sheet && (
        <div className="fixed inset-0 z-50 xl:hidden" role="dialog" aria-modal="true" aria-label="Filters">
          <button type="button" aria-label="Close filters" className="fade-in absolute inset-0 bg-black/45" onClick={() => setSheet(false)} />
          <div className="sheet-up absolute inset-x-0 bottom-0 flex max-h-[86dvh] flex-col rounded-t-[22px] bg-ground">
            <div className="flex items-center px-5 pb-2 pt-4"><h2 className="text-[1.2rem] font-semibold">Filters</h2><button type="button" aria-label="Close" className="focusable ml-auto grid size-10 place-items-center rounded-full bg-surface" onClick={() => setSheet(false)}><X size={18} /></button></div>
            <div className="overflow-y-auto overscroll-contain px-5 pb-6 pt-2">{filters}</div>
            <div className="flex gap-2 border-t border-surface-2 px-5 pb-[calc(0.9rem+env(safe-area-inset-bottom))] pt-3"><button type="button" className="btn btn-primary flex-1 justify-center" onClick={() => setSheet(false)}>Show {nf(rows.length)} {rows.length === 1 ? "stone" : "stones"}</button><button type="button" className="btn btn-quiet" onClick={clear}>Clear</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
