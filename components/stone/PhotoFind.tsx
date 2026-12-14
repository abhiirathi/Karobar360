"use client";
import { useMemo, useRef, useState } from "react";
import { Camera, ImagePlus, Images, MapPin, ScanSearch, X } from "lucide-react";
import { n0 } from "@/lib/stone/calc";
import { firmName, firmOf } from "@/lib/stone/firms";
import { whereIs } from "@/lib/stone/godowns";
import { queryOf, rank, stockOf, strength, STRENGTH_LABEL, type Candidate, type Desc, type GMap, type Hit, type Img } from "@/lib/stone/photomatch";
import { photoKey, stockForPhotos, type FindItem } from "@/lib/stone/photofind";
import { freeCount, freeSqft } from "@/lib/stone/reserve";
import { fileSrc } from "./files";
import type { Ctx } from "./StoneApp";
import { Badge, Empty, Note, Stat } from "./ui";

const MAX_QUERY = 3;
const SHOW = 5;
const FP_VERSION = 2; // bump when the fingerprint changes, so cached ones are made again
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

/** The photo drawn small (long side `max` px): enough for colour, grain and pattern, and quick. */
function pixels(img: HTMLImageElement, max = 160): Img {
  const k = Math.min(1, max / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.max(16, Math.round((img.naturalWidth || img.width) * k)), h = Math.max(16, Math.round((img.naturalHeight || img.height) * k));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, w, h);
  return { data: g.getImageData(0, 0, w, h).data, width: w, height: h };
}

// ─── fingerprints of stock photos, kept on this device so the next search is quick ───

const DB_NAME = "k360-photo-prints";
function idb(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("p");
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
    const px = pixels(await loadImage(fileSrc(src)), 128);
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
  const [all, setAll] = useState(false);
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
      const query = await Promise.all(shots.map(async (s) => queryOf(pixels(await loadImage(s), 160))));
      const store = await idb();
      const photos = stock.entries.flatMap((e) => e.photos.map((p) => p.src));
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
        photos: e.photos.flatMap((p) => { const fp = prints.get(p.src); return fp ? [{ src: p.src, weight: p.weight, desc: fp.desc, map: fp.map }] : []; }),
      })).filter((c) => c.photos.length);
      setHits(rank(query, cands));
      setAll(false);
    } catch {
      ctx.say("Could not read one of the photos. Try another photo.", "neg");
    }
    setBusy(null);
  };

  const shown = hits ? (all ? hits.slice(0, 20) : hits.slice(0, SHOW)) : [];

  return (
    <div className="space-y-6">
      <p className="max-w-[68ch] text-ink-2">
        A buyer liked a pattern? Upload 2–3 photos of it. Sankhya OS compares them with the photos of your lots, slabs and blocks and shows which
        lot it is, how much is left and where it stands. It works on this device, without internet.
      </p>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Lots in stock with photos" value={`${n0(lotsWithPhotos)} of ${n0(lotsInStock.length)}`} sub={lotsInStock.length && lotsWithPhotos < lotsInStock.length ? "Lots without a photo cannot be found" : undefined} tone={lotsInStock.length && lotsWithPhotos < lotsInStock.length * 0.6 ? "warn" : undefined} />
        <Stat label="Stock that can be searched" value={n0(stock.withPhotos)} sub="Lots and blocks with photos" />
        <div className="flex items-center rounded-2xl bg-surface p-4">
          <button className="btn btn-quiet btn-sm" onClick={() => ctx.go("inventory", "gallery")}><Images size={15} />Add stock photos in Gallery</button>
        </div>
      </div>

      <section className="rounded-2xl bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[1.05rem] font-semibold">Buyer&apos;s photos</h2>
          <span className="text-sm text-ink-3">{shots.length} of {MAX_QUERY}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-3">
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
          <button className="btn btn-primary" disabled={!shots.length || !!busy || !stock.entries.length} onClick={find}><ScanSearch size={16} />Find matching stock</button>
          <label className="inline-flex items-center gap-2 text-sm text-ink-2"><input type="checkbox" checked={sold} onChange={(e) => { setSold(e.target.checked); setHits(null); }} />Include sold-out lots</label>
          {busy && <span className="text-sm text-ink-3" role="status">{busy}</span>}
        </div>
      </section>

      {!stock.entries.length && (
        <Empty title="No stock photos yet" action={<button className="btn btn-primary btn-sm" onClick={() => ctx.go("inventory", "gallery")}><Images size={15} />Open Gallery</button>}>
          Photos are matched against the photos of your lots, slabs and blocks. Add a photo of each lot when it arrives at the depot, then come back here.
        </Empty>
      )}

      {hits && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-[1.05rem] font-semibold">Closest matches</h2>
            <span className="text-sm text-ink-3">{hits.length ? `out of ${n0(hits.length)} lots and blocks with photos` : "Nothing to compare with"}</span>
          </div>
          {hits.length > 0 && strength(hits[0].score, hits[1]?.score) !== "strong" && (
            <Note tone="warn">No clear winner. Compare the photos below side by side before you promise a lot to the buyer, or add a sharper photo.</Note>
          )}
          {shown.map((h, i) => <Result key={i} ctx={ctx} hit={h} next={hits[i + 1]?.score} shot={shots[0]} rankNo={i + 1} multi={multi} />)}
          {hits.length > SHOW && !all && <button className="btn btn-quiet btn-sm" onClick={() => setAll(true)}>Show more matches</button>}
          <p className="text-[0.82rem] text-ink-3">Matching compares colours, grain, vein direction and the pattern itself. Always check by eye before reserving.</p>
        </section>
      )}
    </div>
  );
}

function Result({ ctx, hit, next, shot, rankNo, multi }: { ctx: Ctx; hit: Hit<FindItem>; next?: number; shot: string; rankNo: number; multi: boolean }) {
  const s = strength(hit.score, rankNo === 1 ? next : Number.POSITIVE_INFINITY);
  const tone = s === "strong" ? "good" : s === "possible" ? "warn" : "plain";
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
          <Badge tone={tone}>{STRENGTH_LABEL[s]} · {Math.round(hit.score * 100)}%</Badge>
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
