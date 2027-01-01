"use client";
import { useMemo, useRef, useState } from "react";
import { Camera, ImagePlus, Images, MapPin, ScanSearch, X } from "lucide-react";
import { n0 } from "@/lib/stone/calc";
import { firmName, firmOf } from "@/lib/stone/firms";
import { whereIs } from "@/lib/stone/godowns";
import { MATCH_LABEL, queryOf, rank, stockOf, type Candidate, type Desc, type GMap, type Hit, type Img } from "@/lib/stone/photomatch";
import { photoKey, stockForPhotos, type FindItem } from "@/lib/stone/photofind";
import { freeCount, freeSqft } from "@/lib/stone/reserve";
import { fileSrc } from "./files";
import type { Ctx } from "./StoneApp";
import { Badge, Empty, Note, Stat } from "./ui";

const MAX_QUERY = 3;
const TOP_CHOICES = [3, 5, 10] as const;
const PX = 192; // long side of the small copies that are compared
const FP_VERSION = 3; // bump when the fingerprint changes, so cached ones are made again
type Print = { desc: Desc[]; map: GMap };

// ─── decoding photos into small pixel buffers ───

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

/** The photo drawn small (long side `max` px). Halved step by step, so fine flecks are averaged in and not skipped. */
function pixels(img: HTMLImageElement, max = PX): Img {
  let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const k = Math.min(1, max / Math.max(w, h));
  const W = Math.max(16, Math.round(w * k)), H = Math.max(16, Math.round(h * k));
  const draw = (src: CanvasImageSource, cw: number, ch: number) => {
    const c = document.createElement("canvas");
    c.width = cw; c.height = ch;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, cw, ch); // see-through PNGs: white, not black like a dark granite
    g.imageSmoothingQuality = "high";
    g.drawImage(src, 0, 0, cw, ch);
    return { c, g };
  };
  let src: CanvasImageSource = img;
  while (w > W * 2 && h > H * 2) { w = Math.round(w / 2); h = Math.round(h / 2); src = draw(src, w, h).c; }
  return { data: draw(src, W, H).g.getImageData(0, 0, W, H).data, width: W, height: H };
}

// ─── fingerprints of stock photos, kept on this device so the next search is quick ───

const DB_NAME = "k360-photo-prints";
function idb(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try {
      const r = indexedDB.open(DB_NAME, FP_VERSION);
      r.onupgradeneeded = () => { if (r.result.objectStoreNames.contains("p")) r.result.deleteObjectStore("p"); r.result.createObjectStore("p"); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
}
const idbGet = (db: IDBDatabase, k: string) => new Promise<Print | undefined>((res) => { try { const q = db.transaction("p").objectStore("p").get(k); q.onsuccess = () => res(q.result as Print | undefined); q.onerror = () => res(undefined); } catch { res(undefined); } });
const idbPut = (db: IDBDatabase, k: string, v: Print) => { try { db.transaction("p", "readwrite").objectStore("p").put(v, k); } catch {} };

async function stockPrint(src: string, store: IDBDatabase | null): Promise<Print | null> {
  const key = `${FP_VERSION}:${photoKey(src)}`;
  if (store) { const hit = await idbGet(store, key); if (hit) return hit; }
  try {
    const px = pixels(await loadImage(fileSrc(src)));
    const p = stockOf(px);
    if (store) idbPut(store, key, p);
    return p;
  } catch { return null; }
}

const later = () => new Promise((r) => setTimeout(r, 0));

/**
 * Inventory → Find by photo: a buyer likes a pattern, the owner uploads 2–3 photos of it and sees which lot or
 * block in stock it is, how much is left and on which rack it stands.
 */
export default function PhotoFind({ ctx }: { ctx: Ctx }) {
  const { db } = ctx;
  const multi = ctx.firms.length > 1;
  const [shots, setShots] = useState<string[]>([]);
  const [sold, setSold] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [hits, setHits] = useState<Hit<FindItem>[] | null>(null);
  const [top, setTop] = useState<number>(3);
  const pick = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const stock = useMemo(() => stockForPhotos(db, sold), [db, sold]);
  const lotsInStock = db.lots.filter((l) => l.available > 0);
  const lotsWithPhotos = stock.entries.filter((e) => e.item.kind === "lot").length;

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = MAX_QUERY - shots.length;
    const list = [...files].filter((f) => f.type.startsWith("image/")).slice(0, room);
    if (files.length > room) ctx.say(`Up to ${MAX_QUERY} photos. The first ${room} were added.`);
    const urls = await Promise.all(list.map((f) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); })));
    setShots((s) => [...s, ...urls].slice(0, MAX_QUERY));
    setHits(null);
  };

  const find = async () => {
    if (!shots.length) return;
    setHits(null);
    setBusy("Reading the buyer's photos…");
    await later();
    try {
      const query = await Promise.all(shots.map(async (s) => queryOf(pixels(await loadImage(s)))));
      const store = await idb();
      const photos = stock.entries.flatMap((e) => e.photos);
      const uniq = [...new Set(photos)];
      const prints = new Map<string, Print>();
      for (let i = 0; i < uniq.length; i++) {
        if (i % 4 === 0) { setBusy(`Reading stock photos: ${i} of ${uniq.length}`); await later(); }
        const p = await stockPrint(uniq[i], store);
        if (p) prints.set(uniq[i], p);
      }
      setBusy("Matching…");
      await later();
      const cands: Candidate<FindItem>[] = stock.entries.map((e) => ({
        item: e.item,
        photos: e.photos.flatMap((src) => { const fp = prints.get(src); return fp ? [{ src, desc: fp.desc, map: fp.map }] : []; }),
      })).filter((c) => c.photos.length);
      setHits(rank(query, cands));
    } catch {
      ctx.say("Could not read one of the photos. Try another photo.", "neg");
    }
    setBusy(null);
  };

  const matches = hits?.filter((h) => h.match !== "none") ?? [];
  const shown = matches.slice(0, top);

  return (
    <div className="space-y-6">
      <p className="max-lg:hidden max-w-[68ch] text-ink-2">
        A buyer liked a pattern? Upload 2–3 photos of it. Sankhya OS compares them with the photos of your lots, slabs and blocks and shows which
        lot it is, how much is left and where it stands. It works on this device, without internet.
      </p>
      {stock.entries.some((e) => e.photos.some((p) => p.startsWith("/demo-photos/"))) && (
        <p className="-mt-4 text-[0.8rem] text-ink-3">Sample photos from Wikimedia Commons, <a className="underline" href="/demo-photos/CREDITS.txt" target="_blank" rel="noreferrer">photo credits</a>. Try one: open a lot, save its photo and upload it here.</p>
      )}

      <div className="grid gap-3 max-sm:gap-2 sm:grid-cols-3">
        <Stat label="Lots in stock with photos" value={`${n0(lotsWithPhotos)} of ${n0(lotsInStock.length)}`} sub={lotsInStock.length && lotsWithPhotos < lotsInStock.length ? "Lots without a photo cannot be found" : undefined} tone={lotsInStock.length && lotsWithPhotos < lotsInStock.length * 0.6 ? "warn" : undefined} />
        <Stat label="Stock that can be searched" value={n0(stock.withPhotos)} sub="Lots and blocks with photos" />
        <div className="flex items-center rounded-2xl bg-surface p-4">
          <button data-tour="stock-photos" className="btn btn-quiet btn-sm" onClick={() => ctx.go("inventory", "gallery")}><Images size={15} />Add stock photos in Gallery</button>
        </div>
      </div>

      <section className="rounded-2xl bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[1.05rem] font-semibold">Buyer&apos;s photos</h2>
          <span className="text-sm text-ink-3">{shots.length} of {MAX_QUERY}</span>
        </div>
        <div data-tour="shots" className="mt-3 flex w-fit flex-wrap gap-3">
          {shots.map((s, i) => (
            <div key={i} className="relative h-28 w-36 overflow-hidden rounded-xl bg-surface-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s} alt={`Buyer photo ${i + 1}`} className="h-full w-full object-cover" />
              <button className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/55 text-white" aria-label="Remove photo" onClick={() => { setShots((x) => x.filter((_, j) => j !== i)); setHits(null); }}><X size={14} /></button>
            </div>
          ))}
          {shots.length < MAX_QUERY && (
            <div className="flex h-28 w-36 flex-col items-stretch justify-center gap-2 rounded-xl border border-dashed border-surface-3 p-2">
              <button className="btn btn-quiet btn-sm justify-center" onClick={() => pick.current?.click()}><ImagePlus size={15} />Add photo</button>
              <button className="btn btn-quiet btn-sm justify-center sm:hidden" onClick={() => cam.current?.click()}><Camera size={15} />Camera</button>
            </div>
          )}
        </div>
        <input ref={pick} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <p className="mt-3 text-[0.82rem] text-ink-3">Best results: the slab face filling most of the photo, in daylight, without glare. WhatsApp photos are fine. Two or three photos of different parts work better than one.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button data-tour="run" className="btn btn-primary" disabled={!shots.length || !!busy || !stock.entries.length} onClick={find}><ScanSearch size={16} />Find matching stock</button>
          <label className="inline-flex items-center gap-2 text-sm text-ink-2"><input type="checkbox" checked={sold} onChange={(e) => { setSold(e.target.checked); setHits(null); }} />Include sold-out lots</label>
          {busy && <span className="text-sm text-ink-3" role="status">{busy}</span>}
        </div>
      </section>

      {!stock.entries.length && (
        <Empty title="No stock photos yet" action={<button className="btn btn-primary btn-sm" onClick={() => ctx.go("inventory", "gallery")}><Images size={15} />Open Gallery</button>}>
          Photos are matched against the photos of your lots, slabs and blocks. Add a photo of each lot when it arrives at the depot, then come back here.
        </Empty>
      )}

      {hits && !matches.length && (
        <Empty title="No match in your stock">
          {hits.length
            ? `None of your ${n0(hits.length)} lots and blocks with photos looks like this photo. The closest is a ${Math.round(hits[0].score * 100)}% match. Check that the photo shows the slab face, in daylight and without glare.`
            : "Nothing to compare with"}
        </Empty>
      )}

      {matches.length > 0 && hits && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-[1.05rem] font-semibold">Closest matches</h2>
            <span className="text-sm text-ink-3">{`${n0(matches.length)} of ${n0(hits.length)} lots and blocks with photos`}</span>
            <div className="ml-auto flex items-center gap-1" role="group" aria-label="How many matches to show">
              <span className="mr-1 text-[0.82rem] text-ink-3">Show</span>
              {TOP_CHOICES.map((n) => (
                <button key={n} type="button" aria-pressed={top === n} onClick={() => setTop(n)}
                  className={`focusable rounded-full border px-3 py-1 text-[0.82rem] font-medium transition-colors ${top === n ? "border-accent bg-accent-soft text-ink" : "border-surface-2 bg-surface text-ink-2 hover:border-surface-3"}`}>{`Top ${n}`}</button>
              ))}
            </div>
          </div>
          {matches[0].match === "close" && <Note>The stone looks very alike, but the marks do not line up with a stock photo, so it may be another slab or a look-alike. Compare the photos before you promise a lot to the buyer.</Note>}
          {matches[0].match === "similar" && <Note tone="warn">Only a similar look, not a sure match. Compare the photos below side by side, or add a sharper photo.</Note>}
          {shown.map((h, i) => <Result key={i} ctx={ctx} hit={h} shot={shots[0]} rankNo={i + 1} multi={multi} />)}
          <p className="text-[0.82rem] text-ink-3">Matching compares colours, flecks, grain, veins and the marks themselves. Always check by eye before reserving.</p>
        </section>
      )}
    </div>
  );
}

function Result({ ctx, hit, shot, rankNo, multi }: { ctx: Ctx; hit: Hit<FindItem>; shot: string; rankNo: number; multi: boolean }) {
  const m = hit.match === "none" ? "similar" : hit.match;
  const tone = m === "slab" ? "good" : m === "close" ? "info" : "plain";
  const S = ctx.root.settings;
  const it = hit.item;
  let title: string, sub: string, where: string, stockText: string, open: () => void;
  if (it.kind === "lot") {
    const l = it.lot;
    title = `Lot ${l.lotNo}`;
    sub = [l.variety, `${l.thicknessMm} mm ${l.finish}`, `grade ${l.grade}`, it.block ? `block ${it.block.no}` : ""].filter(Boolean).join(" · ");
    where = `${l.site === "depot" ? "Depot" : l.site === "unit" ? "Unit" : "Mine"}${l.location ? ` · ${l.location}` : " · rack not entered"}`;
    stockText = l.available > 0 ? `${n0(freeCount(l))} slabs free · ${n0(freeSqft(l))} sq ft` : "Sold out";
    open = () => ctx.go("inventory", `slabs:open:${l.id}`);
  } else {
    const b = it.block;
    title = `Block ${b.no}`;
    sub = [b.variety, b.l ? `${b.l} × ${b.w} × ${b.h} cm` : "", `grade ${b.grade}`].filter(Boolean).join(" · ");
    where = whereIs(b);
    stockText = "Not cut yet";
    open = () => ctx.go("inventory", `blocks:open:${b.id}`);
  }
  const firm = multi ? firmName(S, firmOf(it.kind === "lot" ? it.lot : it.block, S)) : "";
  return (
    <div className="grid gap-4 rounded-2xl bg-surface p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
      <div className="flex gap-2">
        <figure className="w-28">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shot} alt="Buyer's photo" className="h-20 w-28 rounded-lg object-cover" />
          <figcaption className="mt-1 text-[0.72rem] text-ink-3">Buyer</figcaption>
        </figure>
        <figure className="w-28">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={fileSrc(hit.photo)} alt="Closest stock photo" className="h-20 w-28 rounded-lg object-cover" />
          <figcaption className="mt-1 text-[0.72rem] text-ink-3">In stock</figcaption>
        </figure>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="num text-[0.8rem] text-ink-3">#{rankNo}</span>
          <span className="font-semibold">{title}</span>
          <Badge tone={tone}>{MATCH_LABEL[m]} · {Math.round(hit.score * 100)}%</Badge>
        </div>
        <div className="mt-0.5 truncate text-[0.86rem] text-ink-2">{sub}</div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[0.9rem]">
          <span className="inline-flex items-center gap-1.5 font-medium"><MapPin size={15} className="text-accent" />{where}</span>
          <span className="text-ink-2">{stockText}</span>
          {firm && <span className="text-ink-3">{firm}</span>}
        </div>
        {hit.per.length > 1 && <div className="mt-1 text-[0.78rem] text-ink-3">Each photo: {hit.per.map((p) => `${Math.round(p * 100)}%`).join(" · ")}</div>}
      </div>
      <button className="btn btn-quiet btn-sm justify-self-start" onClick={open}>Open {it.kind === "lot" ? "lot" : "block"}</button>
    </div>
  );
}
