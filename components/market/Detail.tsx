"use client";
import { useEffect, useMemo, useRef, useState, ViewTransition } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Phone, ShieldCheck, X, ZoomIn, CalendarDays } from "lucide-react";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { CARE, at, materialLabel, texUrl } from "@/lib/market/stones";
import { cmToFtIn, nf, stoneKg, stoneNeed } from "@/lib/market/calc";
import type { RoomKey } from "@/lib/market/rooms";
import type { ListingFull, Yard } from "@/lib/market/types";
import { Checked, Free, useLive } from "./live";
import { AreaInputs, useArea } from "./Calc";
import Enquire, { hit, waHref, waText, type Ask } from "./Enquire";
import Room, { RoomTabs } from "./Room";
import { SaveButton } from "./saved";
import { Pic, light, sizeOf, Price } from "./Slab";
import BookMatch from "./BookMatch";
import { useWhere } from "./where";

/** The picture of the stone, large; the pointer is a lens over the veins. */
function Photos({ x }: { x: ListingFull }) {
  const pics = x.photos.length ? x.photos : [texUrl(x.tex)];
  const [i, setI] = useState(0), [full, setFull] = useState(false);
  const lens = useRef<HTMLDivElement>(null), dlg = useRef<HTMLDialogElement>(null);
  const src = pics[Math.min(i, pics.length - 1)];
  const move = (e: React.PointerEvent<HTMLElement>) => {
    light(e);
    const n = lens.current;
    if (!n || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    n.style.opacity = "1"; n.style.left = `${px * 100}%`; n.style.top = `${py * 100}%`; n.style.backgroundPosition = `${px * 100}% ${py * 100}%`;
  };
  useEffect(() => { const d = dlg.current; if (full && !d?.open) d?.showModal(); if (!full && d?.open) d.close(); }, [full]);
  const step = (n: number) => setI((i + n + pics.length) % pics.length);
  return (
    <div>
      <div className="relative">
        <ViewTransition name={`stone-${x.yard}-${x.id}`} share="slab" default="none">
          <button type="button" onClick={() => setFull(true)} aria-label="Open the photo full screen" onPointerMove={move} onPointerLeave={() => { if (lens.current) lens.current.style.opacity = "0"; }} className="slabpic lit focusable block aspect-[4/3] w-full cursor-zoom-in sm:aspect-[8/5] lg:aspect-[8/6.2]">
            <Pic src={src} alt={x.photos.length ? `${x.name} at ${x.company}, photo ${i + 1}` : `Drawing of ${x.name}`} eager sizes="(min-width: 1024px) 60vw, 100vw" />
          </button>
        </ViewTransition>
        <div ref={lens} aria-hidden className="pointer-events-none absolute z-10 size-52 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/80 opacity-0 shadow-2xl transition-opacity duration-200 max-sm:hidden" style={{ backgroundImage: `url(${at(src, 1920)})`, backgroundSize: "2100px auto" }} />
        <span className="pointer-events-none absolute bottom-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-[0.82rem] text-white backdrop-blur"><ZoomIn size={14} />{pics.length > 1 ? `${i + 1} of ${pics.length}` : "Zoom"}</span>
        {(x.sample || !x.photos.length) && <span className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full bg-black/55 px-3 py-1.5 text-[0.82rem] text-white backdrop-blur">{x.sample ? "Sample stock" : "Drawing, ask the company for photos"}</span>}
      </div>
      {pics.length > 1 && <div className="no-bar mt-2 flex gap-2 overflow-x-auto p-1">{pics.map((p, n) => <button key={p} type="button" aria-label={`Photo ${n + 1}`} aria-pressed={n === i} onClick={() => setI(n)} className={`focusable h-16 w-24 shrink-0 overflow-hidden rounded-[2px] ${n === i ? "ring-2 ring-accent ring-offset-2 ring-offset-ground" : "opacity-75 hover:opacity-100"}`}><img src={at(p, 360)} alt="" loading="lazy" className="h-full w-full object-cover" /></button>)}</div>}
      <dialog ref={dlg} onClose={() => setFull(false)} aria-label={`${x.name}, full screen`} onKeyDown={(e) => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); }} className="m-0 h-dvh max-h-none w-screen max-w-none bg-black/95 p-0 backdrop:bg-black">
        {full && <div className="relative grid h-full place-items-center">
          <img src={at(src, 1920)} alt={x.name} className="max-h-[100dvh] max-w-full object-contain" />
          <button type="button" onClick={() => setFull(false)} aria-label="Close" className="absolute right-4 top-4 grid size-11 place-items-center rounded-full bg-white/15 text-white"><X size={20} /></button>
          {pics.length > 1 && <><button type="button" onClick={() => step(-1)} aria-label="Previous photo" className="absolute left-3 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white"><ChevronLeft /></button><button type="button" onClick={() => step(1)} aria-label="Next photo" className="absolute right-3 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white"><ChevronRight /></button></>}
        </div>}
      </dialog>
    </div>
  );
}

export default function Detail({ x, yard }: { x: ListingFull; yard: Yard }) {
  const l = useLive(x), a = useArea("10", "12"), w = useWhere();
  const [ids, setIds] = useState<string[]>([]), [items, setItems] = useState(x.items), [open, setOpen] = useState<string | null>(null), [room, setRoom] = useState<RoomKey>(x.material === "granite" || x.material === "quartzite" ? "kitchen" : "living");
  const [all, setAll] = useState(false);
  useEffect(() => { hit(x.yard, "v", x.id); }, [x.yard, x.id]);
  // Something sold or was reserved while the page is open: fetch which slabs are left.
  const sent = useRef(false);
  const known = useRef(`${x.sqft}/${x.slabs}`);
  useEffect(() => {
    const k = `${l.sqft}/${l.slabs}`;
    if (k === known.current || !x.items.length) return;
    known.current = k;
    fetch(`/api/market/stone?yard=${encodeURIComponent(x.yard)}&id=${encodeURIComponent(x.id)}`, { cache: "no-store" }).then((r) => r.json()).then((j) => { if (Array.isArray(j.items)) setItems(j.items); }).catch(() => {});
  }, [l.sqft, l.slabs, x.yard, x.id, x.items.length]);

  const free = useMemo(() => new Set(items.filter((s) => s.free).map((s) => s.id)), [items]);
  const mine = ids.filter((i) => free.has(i)), lost = ids.length - mine.length;
  const sel = items.filter((s) => mine.includes(s.id)), selSqft = sel.reduce((s, q) => s + q.sqft, 0);
  const avg = l.slabs > 0 && l.sqft > 0 ? l.sqft / l.slabs : x.l && x.w ? (x.l * x.w) / 929.03 : 0;
  const need = stoneNeed({ area: a.area, waste: a.waste, slabSqft: avg });
  const enough = l.sqft < 0 || l.sqft >= need.buy;
  const take = () => { let s = 0; const out: string[] = []; for (const q of items) { if (s >= need.buy) break; if (q.free) { out.push(q.id); s += q.sqft; } } setIds(out); document.getElementById("slabs")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); };
  const ask: Ask = { yard: x.yard, id: x.id, name: x.name, code: x.code, company: x.company, ...(mine.length ? { slabIds: mine, slabs: mine.length, sqft: selSqft } : {}) };
  const seller = { yard: x.yard, company: yard.name, whatsapp: yard.whatsapp, sample: yard.sample };
  const facts: [string, React.ReactNode][] = x.kind === "block"
    ? [["Stone", materialLabel(x.material)], ["Block size", sizeOf(x)], ["Weight", x.tonnes ? `${x.tonnes} tonnes` : ""], ["Grade", x.grade], ["Origin", x.imported ? "Imported" : "Indian"], ["Block number", x.code]]
    : [["Stone", materialLabel(x.material)], ["Thickness", x.thicknessMm ? `${x.thicknessMm} mm` : ""], ["Finish", x.finish], ["Usual slab", sizeOf(x)], ["Grade", x.grade], ["Origin", x.imported ? "Imported" : "Indian"], ["Lot number", x.code]];
  const shown = all ? items : items.slice(0, 18), scale = Math.max(1, ...items.map((s) => s.l || 0));
  const pic = x.photos[0] ?? texUrl(x.tex), isPhoto = !!x.photos.length && !x.photos[0].startsWith("/market/");

  return (
    <>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-12 xl:grid-cols-[minmax(0,1fr)_28rem]">
        <Photos x={x} />
        <div>
          <h1 className="cond text-[2.9rem] sm:text-[3.6rem]">{x.name}</h1>
          {x.aliases.length > 0 && <p className="mt-1 text-[0.95rem] text-ink-3">Also sold as {x.aliases.join(", ")}</p>}
          <div className="mt-4"><Price x={x} big />{l.rate > 0 && <p className="text-[0.86rem] text-ink-3">Before GST and delivery</p>}</div>
          <p className="mt-2 text-[1.12rem]"><Free x={x} /></p>
          <Checked className="mt-1 text-[0.84rem] text-ink-3" />
          {x.text && <p className="mt-4 text-ink-2">{x.text}</p>}
          <div className="mt-6 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary !px-6 !py-3.5 text-[1rem]" onClick={() => setOpen("price")} disabled={l.sold}>{l.sold ? "Sold out" : mine.length ? `Ask about ${mine.length} slab${mine.length === 1 ? "" : "s"}` : "Ask for the best price"}</button>
            {yard.whatsapp && !l.sold && <a className="btn btn-quiet !py-3.5" target="_blank" rel="noreferrer" href={waHref(yard.whatsapp, waText(seller, [ask]))} onClick={() => hit(x.yard, "w", x.id)}><WhatsAppIcon size={18} />WhatsApp</a>}
          </div>
          {l.sold && w.slug && <p className="mt-3 text-[0.95rem] text-ink-2">The last of this lot has gone. <a className="mk-link font-medium text-accent" href={`${w.home || "/"}#stock`}>See what is in stock</a></p>}
          {l.sold && !w.slug && <p className="mt-3 text-[0.95rem] text-ink-2">The last of this lot has gone. <Link className="mk-link font-medium text-accent" href={`/marketplace/requirement?stone=${encodeURIComponent(x.name)}`}>Get quotes</Link> and suppliers with the same stone will reply.</p>}
          <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-surface-3 pt-6 text-[0.98rem]">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-[0.88rem] text-ink-3">{k}</dt><dd className="mt-0.5 font-medium">{v}</dd></div>)}</dl>
          <div className="mt-6 border-t border-surface-3 pt-6">
            <a href={w.slug ? w.home || "/" : `/marketplace/stones?company=${yard.slug}`} className="focusable group flex items-center gap-3.5">
              {yard.logo ? <img src={at(yard.logo, 96)} alt="" className="size-13 shrink-0 rounded-[3px] bg-white object-contain" /> : <span className="cond grid size-13 shrink-0 place-items-center rounded-[3px] bg-surface text-[1.6rem]" aria-hidden>{yard.name.slice(0, 1)}</span>}
              <span className="min-w-0"><span className="block truncate font-semibold group-hover:text-accent">{yard.name}</span><span className="block truncate text-[0.9rem] text-ink-2">{[yard.city, `${yard.lots + yard.blocks} stones in stock`].filter(Boolean).join(", ")}</span></span>
            </a>
            <div className="mt-4 flex flex-wrap gap-2">{!l.sold && <button type="button" className="btn btn-quiet" onClick={() => setOpen("visit")}><CalendarDays size={16} />Book a visit</button>}<SaveButton x={x} label />{yard.phone && <a className="btn btn-quiet" href={`tel:${yard.phone.replace(/[^\d+]/g, "")}`} onClick={() => hit(x.yard, "w", x.id)}><Phone size={16} />Call</a>}</div>
            {!w.slug && !yard.sample && <p className="mt-4 flex gap-2 text-[0.9rem] text-ink-2"><ShieldCheck size={17} className="mt-0.5 shrink-0 text-accent" aria-hidden />We keep supplier names private. Send your enquiry here and this supplier contacts you.</p>}
          </div>
        </div>
      </div>

      {x.kind === "slab" && items.length > 0 && !l.sold && (
        <section id="slabs" className="scroll-mt-6 pt-20" aria-labelledby="slabs-h">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <div><h2 id="slabs-h" className="cond text-[2.3rem] sm:text-[3rem]">Pick your slabs</h2><p className="mt-2 max-w-[56ch] text-ink-2">Every slab of this lot, drawn to size. The grey ones are kept for another buyer.</p></div>
            <p className="num text-[1.05rem]" aria-live="polite">{mine.length ? <><b className="font-semibold">{mine.length} picked</b>, {nf(selSqft)} sq ft{l.rate > 0 && `, about ₹${nf(selSqft * l.rate)}`}</> : <span className="text-ink-3">None picked yet</span>}</p>
          </div>
          {lost > 0 && <p className="mt-4 rounded-xl bg-warn-soft px-4 py-2.5 text-[0.95rem]">{lost} of the slabs you picked {lost === 1 ? "has" : "have"} just been taken. The rest are still free.</p>}
          <div className="mt-7 flex flex-wrap items-end gap-x-3 gap-y-6">
            {shown.map((s, i) => {
              const w = s.l ? Math.max(0.5, s.l / scale) : 0.8, on = mine.includes(s.id);
              return (
                <button key={s.id} type="button" disabled={!s.free} aria-pressed={on} onClick={() => setIds(on ? ids.filter((q) => q !== s.id) : [...ids, s.id])} className="focusable pick-in group w-[calc(50%-6px)] text-left sm:w-auto" style={{ ["--i" as string]: Math.min(i, 24) }}>
                  <span className="pick block w-full sm:w-[calc(var(--w)*11.5rem)]" data-on={on} style={{ ["--w" as string]: w, aspectRatio: s.l && s.w ? `${s.l} / ${s.w}` : "8 / 5", backgroundImage: `url(${s.photo ? at(s.photo, 360) : pic.startsWith("/market/") ? pic.replace(".webp", "-s.webp") : at(pic, 360)})`, backgroundPosition: s.photo ? "center" : `${(i * 37) % 100}% ${(i * 61) % 100}%`, backgroundSize: s.photo ? "cover" : "190%", ...(on ? { boxShadow: "0 0 0 2px var(--ground), 0 0 0 4px var(--accent)" } : {}), ...(s.free ? {} : { filter: "grayscale(1)", opacity: 0.35 }) }} />
                  <span className="num mt-2 block text-[0.86rem] text-ink-2">{s.l && s.w ? `${cmToFtIn(s.l)} × ${cmToFtIn(s.w)}` : `Slab ${i + 1}`}<span className="block text-ink-3">{s.free ? `${nf(s.sqft)} sq ft${s.grade ? `, grade ${s.grade}` : ""}` : "Kept for a buyer"}</span></span>
                </button>
              );
            })}
          </div>
          <div className="mt-7 flex flex-wrap gap-2">
            {items.length > 18 && !all && <button type="button" className="btn btn-quiet" onClick={() => setAll(true)}>Show all {items.length} slabs</button>}
            {mine.length > 0 && <><button type="button" className="btn btn-primary" onClick={() => setOpen("hold")}>Ask to hold {mine.length === 1 ? "this slab" : `these ${mine.length} slabs`}</button><button type="button" className="btn btn-quiet" onClick={() => setIds([])}>Clear</button></>}
          </div>
        </section>
      )}

      {x.kind === "slab" && (
        <section className="pt-20" aria-labelledby="room-h">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4"><h2 id="room-h" className="cond text-[2.3rem] sm:text-[3rem]">See it in a room</h2><RoomTabs room={room} onRoom={setRoom} /></div>
          <Room room={room} src={isPhoto ? at(pic, 1280) : pic} photo={isPhoto} label={`${x.name} in a room`} className="mt-6 aspect-[4/5] w-full sm:aspect-[8/5]" />
          <p className="mt-3 text-[0.9rem] text-ink-3">{isPhoto ? "Made from the middle of the seller's photo. Colour changes with your screen and the light, so see the slab before you buy." : "Made from a drawing of this kind of stone, not this lot. Ask the supplier for photos."}</p>
        </section>
      )}

      {x.kind === "slab" && !["granite", "sandstone"].includes(x.material) && <BookMatch src={isPhoto ? at(pic, 720) : pic} name={x.name} photo={isPhoto} />}

      {x.kind === "slab" && (
        <section className="grid gap-10 pt-20 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className="cond text-[2.3rem] sm:text-[3rem]">Will this lot be enough?</h2>
            <div className="mt-6"><AreaInputs a={a} /></div>
          </div>
          <div className="lg:pt-3">
            <p className="cond num text-[3.4rem] sm:text-[4.2rem]">{nf(need.buy)} sq ft</p>
            <p className="mt-2 text-[1.05rem]">{l.sqft < 0 ? `About ${need.slabs} slabs. Ask the supplier if they have this much.` : enough ? <><b className="font-semibold">Yes.</b> About {need.slabs} slab{need.slabs === 1 ? "" : "s"}{x.thicknessMm ? `, ${nf(Math.round(stoneKg(need.buy, x.thicknessMm) / 10) * 10)} kg` : ""}{l.rate > 0 ? `, near ₹${nf(need.buy * l.rate)} for the stone` : ""}.</> : <><b className="font-semibold">Not quite.</b> {nf(l.sqft)} sq ft is free. Ask if they can match it from the next block.</>}</p>
            {enough && items.length > 0 && need.buy > 0 && !l.sold && <button type="button" className="btn btn-quiet mt-5" onClick={take}>Pick that many slabs</button>}
            <p className="mt-6 max-w-[56ch] text-[0.95rem] text-ink-2">{CARE[x.material] ?? CARE.other}</p>
          </div>
        </section>
      )}

      {/* On a phone the action stays in reach. */}
      {!l.sold && <div className="fixed inset-x-0 bottom-[calc(3.9rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-2 border-t border-surface-3 bg-ground/95 px-4 pb-2.5 pt-2.5 backdrop-blur lg:hidden"><button type="button" className="btn btn-primary flex-1 justify-center" onClick={() => setOpen(mine.length ? "hold" : "price")}>{mine.length ? `Ask about ${mine.length} slab${mine.length === 1 ? "" : "s"}` : "Ask for price"}</button>{yard.whatsapp && <a className="btn btn-quiet" aria-label="WhatsApp" target="_blank" rel="noreferrer" href={waHref(yard.whatsapp, waText(seller, [ask]))} onClick={() => hit(x.yard, "w", x.id)}><WhatsAppIcon size={20} /></a>}</div>}
      <Enquire open={!!open} want={open ?? "price"} onClose={() => { setOpen(null); if (sent.current) { sent.current = false; setIds([]); } }} items={[ask]} seller={seller} onSent={() => { sent.current = true; }} />
    </>
  );
}
