"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, ChevronLeft, ChevronRight, FileDown, ImagePlus, Images, Trash2, Upload, X } from "lucide-react";
import { blockCost, cbm, dmy, n0, n2, rs, rs2, nt } from "@/lib/stone/calc";
import { lotUnit } from "@/lib/stone/costing";
import { firmName, firmOf } from "@/lib/stone/firms";
import { blockIn, whereIs } from "@/lib/stone/godowns";
import { MAX_PHOTOS, addPhotos, indexOf, kindLabel, matchFile, photosOf, removePhoto, type GKind, type GRef } from "@/lib/stone/gallery";
import { SLAB_STATUS, slabCount } from "@/lib/stone/slabs";
import type { Block, Slab, SlabLot } from "@/lib/stone/types";
import { fileSrc } from "./files";
import { blockNames, lotAliases, lotNames } from "@/lib/stone/aliases";
import { isDirectBlock } from "@/lib/stone/directblock";
import PdfCatalogue from "./PdfCatalogue";
import type { Ctx } from "./StoneApp";
import { Drawer, F, Filter, Note, Pick, Seg, Stat, readPhoto, sizeText, useDimUnit } from "./ui";

type Item = { ref: GRef; title: string; sub: string; photos: string[]; facts: [string, string][]; find: string; quality: string; date: string };
type Show = "all" | "with" | "without";
const BATCH = 5; // photos per save, so one request stays well under the upload limit

/**
 * Inventory → Gallery: every block, lot and slab with its photos and details. Photos are added here on a PC or
 * on the phone (camera), one record at a time, or many at once matched to their block, lot or slab number by file name.
 */
export default function Gallery({ ctx }: { ctx: Ctx }) {
  const [dimU] = useDimUnit();
  const { db } = ctx;
  const R = ctx.root;
  const C = ctx.costs;
  const S = R.settings;
  const multi = ctx.firms.length > 1;
  const [kind, setKind] = useState<GKind>("block");
  const [show, setShow] = useState<Show>("all");
  const [quality, setQuality] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<GRef | null>(null);
  const [upload, setUpload] = useState(false);
  const [pdf, setPdf] = useState(false);
  const [limit, setLimit] = useState(60); // cards drawn at once; more on request
  const canBlocks = ctx.edit("blocks") || ctx.edit("quarry") || ctx.edit("processing");
  const canSlabs = ctx.edit("stock") || ctx.edit("processing");
  const canEdit = (k: GKind) => (k === "block" ? canBlocks : canSlabs);
  const party = (id?: string) => R.parties.find((p) => p.id === id)?.company;

  const blockItem = (b: Block): Item => {
    const from = b.source === "own_mine" ? `Own quarry${b.mine ? ` · ${b.mine}` : ""}` : party(b.supplierId) ?? (b.source === "import" ? b.mine || "Import" : b.mine || "—");
    const t = b.tonnes || b.billedTonnes;
    const facts: [string, string][] = [
      ["Quality", `${b.variety} · ${b.stoneType} · grade ${b.grade}`],
      ...(b.aliases?.length ? [["Alias names", b.aliases.join(", ")] as [string, string]] : []),
      [b.source === "own_mine" ? "Quarry" : "Supplier", from],
      [b.source === "own_mine" ? "Extracted on" : "Bill date", b.date ? dmy(b.date) : "—"],
      ["Received on", b.receivedOn ? dmy(b.receivedOn) : "Not yet"],
      ["Weight", b.tonnes ? `${nt(b.tonnes)} t weighed${b.billedTonnes ? ` · ${nt(b.billedTonnes)} t billed` : ""}` : `${nt(b.billedTonnes)} t ${b.source === "own_mine" || isDirectBlock(b) ? "estimated" : "billed"}`],
      ["Size", b.l ? `${sizeText([b.l, b.w, b.h], dimU)} · ${n2(cbm(b))} CBM` : "—"],
      ["Where", whereIs(b)],
      ...(b.invoiceNo ? [["Bill no.", b.invoiceNo] as [string, string]] : []),
      ...(b.vehicleNo ? [["Vehicle", b.vehicleNo] as [string, string]] : []),
      ...(b.eRawanna ? [["e-Rawanna", b.eRawanna] as [string, string]] : []),
      ...(C && t ? [["Cost", `${rs(blockCost(b))} · ${rs(blockCost(b) / t)}/t`] as [string, string]] : []),
      ...(multi ? [["Firm", firmName(S, firmOf(b, S))] as [string, string]] : []),
      ...(b.defects ? [["Defects", b.defects] as [string, string]] : []),
    ];
    return { ref: { kind: "block", id: b.id, no: b.no }, title: b.no, sub: `${b.variety} · ${nt(t)} t · ${whereIs(b)}`, photos: b.photos ?? [], facts, find: `${b.no} ${blockNames(b)} ${from} ${b.vehicleNo} ${b.invoiceNo}`, quality: b.variety, date: b.receivedOn || b.date };
  };
  const lotItem = (l: SlabLot): Item => {
    const blk = R.blocks.find((b) => b.id === l.blockId);
    const came = blockIn(blk);
    const facts: [string, string][] = [
      ["Quality", `${l.variety} · ${l.thicknessMm} mm ${l.finish.toLowerCase()} · grade ${l.grade}`],
      ...(lotAliases(R, l).length ? [["Alias names", lotAliases(R, l).join(", ")] as [string, string]] : []),
      ["From", blk ? `Block ${blk.no}` : l.source === "purchase" ? `Bought${party(l.supplierId) ? ` from ${party(l.supplierId)}` : ""}` : l.shipmentId ? "Import" : "—"],
      ...(came ? [[`Block ${came.how} on`, dmy(came.date)] as [string, string]] : []),
      ["Date", `${dmy(l.createdAt)} · ${l.blockId ? "cut" : "bought"}`],
      ["Slabs", `${slabCount(l)} in stock of ${l.slabs?.length || l.pieces}`],
      ["Sq ft", `${n0(l.available)} in stock of ${n0(l.sqft)}`],
      ["Where", `${l.site === "depot" ? "Depot" : "Unit"}${l.location ? ` · ${l.location}` : ""}`],
      ...(l.listRate ? [["List price", `${rs(l.listRate)}/sq ft`] as [string, string]] : []),
      ...(C ? [["Cost", `${rs2(lotUnit(R, l))}/sq ft`] as [string, string]] : []),
      ...(multi ? [["Firm", firmName(S, firmOf(l, S))] as [string, string]] : []),
    ];
    return { ref: { kind: "lot", id: l.id, no: l.lotNo }, title: `Lot ${l.lotNo}`, sub: `${l.variety} · ${n0(l.available)} sq ft · ${slabCount(l)} slabs`, photos: l.photos ?? [], facts, find: `${l.lotNo} ${blk?.no ?? ""} ${lotNames(R, l)} ${l.location}`, quality: l.variety, date: l.createdAt };
  };
  const slabItem = (x: Slab, l: SlabLot): Item => {
    const blk = R.blocks.find((b) => b.id === (x.blockId || l.blockId));
    const facts: [string, string][] = [
      ["Quality", `${l.variety} · ${l.thicknessMm} mm ${l.finish.toLowerCase()} · grade ${x.grade}`],
      ...(lotAliases(R, l).length ? [["Alias names", lotAliases(R, l).join(", ")] as [string, string]] : []),
      ["Lot", l.lotNo],
      ["Block", blk?.no ?? "—"],
      ["Size", x.l ? `${sizeText([x.l, x.w], dimU)} · ${n2(x.sqft)} sq ft` : `${n2(x.sqft)} sq ft`],
      ["Status", SLAB_STATUS[x.status] ?? x.status],
      ["Where", `${l.site === "depot" ? "Depot" : "Unit"}${l.location ? ` · ${l.location}` : ""}`],
      ...(x.note ? [["Note", x.note] as [string, string]] : []),
    ];
    return { ref: { kind: "slab", id: x.id, lotId: l.id, no: x.no }, title: x.no, sub: `${l.variety} · ${n2(x.sqft)} sq ft · ${SLAB_STATUS[x.status] ?? x.status}`, photos: x.photos ?? [], facts, find: `${x.no} ${l.lotNo} ${blk?.no ?? ""} ${lotNames(R, l)}`, quality: l.variety, date: l.createdAt };
  };

  const items = useMemo(() => ({
    block: db.blocks.filter((b) => b.status !== "written_off").map(blockItem),
    lot: db.lots.map(lotItem),
    slab: db.lots.flatMap((l) => (l.slabs ?? []).filter((x) => x.status !== "broken" && x.status !== "missing").map((x) => slabItem(x, l))),
  }), [db, R, C]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = items[kind];
  const qualities = [...new Set(list.map((i) => i.quality).filter(Boolean))].sort();
  const shown = list
    .filter((i) => show === "all" || (show === "with" ? i.photos.length > 0 : i.photos.length === 0))
    .filter((i) => !quality || i.quality === quality)
    .filter((i) => !q.trim() || i.find.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(b.photos.length > 0) - Number(a.photos.length > 0) || (b.date || "").localeCompare(a.date || ""));
  const withPhotos = (k: GKind) => items[k].filter((i) => i.photos.length).length;
  const total = items.block.concat(items.lot, items.slab).reduce((a, i) => a + i.photos.length, 0);
  const current = open ? list.find((i) => i.ref.id === open.id) ?? [...items.block, ...items.lot, ...items.slab].find((i) => i.ref.id === open.id) : null;

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 max-lg:hidden lg:grid-cols-4 lg:gap-3">
        <Stat label="Blocks with photos" value={`${withPhotos("block")} of ${items.block.length}`} sub="Block no., supplier, weight, papers" />
        <Stat label="Lots with photos" value={`${withPhotos("lot")} of ${items.lot.length}`} sub="Slab lots at the unit and depot" />
        <Stat label="Slabs with photos" value={`${withPhotos("slab")} of ${items.slab.length}`} sub="Each slab, by its own number" />
        <Stat label="Photos" value={n0(total)} sub="From the PC or the phone" />
      </div>

      <div className="flex flex-wrap items-center gap-2 lg:mt-8 lg:gap-3">
        <Seg tour="tabs" value={kind} onChange={(k) => { setKind(k); setQuality(""); setLimit(60); }} tabs={[{ key: "block", label: "Blocks", count: items.block.length }, { key: "lot", label: "Lots", count: items.lot.length }, { key: "slab", label: "Slabs", count: items.slab.length }]} />
        <Filter label="Show" value={show} onChange={setShow} options={[{ key: "all", label: "All" }, { key: "with", label: "With photos", count: list.filter((i) => i.photos.length).length }, { key: "without", label: "Without photos", count: list.filter((i) => !i.photos.length).length }]} />
        {qualities.length > 1 && <Filter label="Quality" value={quality} onChange={setQuality} options={[{ key: "", label: "All" }, ...qualities.map((v) => ({ key: v, label: v, count: list.filter((i) => i.quality === v).length }))]} />}
        <div className="ml-auto flex flex-wrap gap-2">
          <button data-tour="share" className="btn btn-quiet btn-sm" onClick={() => setPdf(true)}><FileDown size={15} />PDF catalogue</button>
          {(canBlocks || canSlabs) && <button data-tour="add" className="btn btn-primary btn-sm" onClick={() => setUpload(true)}><Upload size={15} />Add photos</button>}
        </div>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={kind === "block" ? "Find block no., quality, supplier, vehicle" : kind === "lot" ? "Find lot no., block no., quality, rack" : "Find slab no., lot no., block no."} className="field mt-4 max-w-md" aria-label="Search the gallery" />

      {shown.length ? (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {shown.slice(0, limit).map((i) => (
            <li key={i.ref.id}>
              <button onClick={() => setOpen(i.ref)} className="focusable group block w-full overflow-hidden rounded-2xl bg-surface text-left transition-transform duration-200 hover:-translate-y-0.5">
                <div className="relative aspect-[4/3] overflow-hidden bg-surface-2">
                  {i.photos[0]
                    ? <img src={fileSrc(i.photos[0])} alt={`${kindLabel(i.ref.kind)} ${i.ref.no}`} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                    : <div className="grid h-full w-full place-items-center text-ink-3"><span className="flex flex-col items-center gap-1.5 text-[0.8rem]"><ImagePlus size={22} />No photo yet</span></div>}
                  {i.photos.length > 1 && <span className="num absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[0.72rem] text-white"><Images size={12} />{i.photos.length}</span>}
                </div>
                <div className="p-3">
                  <div className="truncate font-semibold">{i.title}</div>
                  <div className="truncate text-[0.8rem] text-ink-3">{i.sub}</div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {shown.length > limit && <div className="mt-4 text-center"><button className="btn btn-quiet" onClick={() => setLimit((n) => n + 120)}>Show more · {n0(shown.length - limit)} left</button></div>}
      {!shown.length && <div className="mt-4 rounded-2xl bg-surface px-4 py-12 text-center text-ink-3">{list.length ? "Nothing matches. Clear the search or filters." : kind === "block" ? "No blocks yet." : kind === "lot" ? "No slab lots yet." : "No slabs tracked one by one yet."}</div>}
      <p className="mt-3 text-[0.8rem] text-ink-3 max-lg:hidden">Photos taken on the phone go to the right record by number: open Add photos on the phone, type or pick the block, lot or slab no., and take the photo. Many photos at once are matched by their file names.</p>

      {current && <Detail ctx={ctx} item={current} canEdit={canEdit(current.ref.kind)} onClose={() => setOpen(null)} />}
      {pdf && <PdfCatalogue ctx={ctx} onClose={() => setPdf(false)} />}
      {upload && <UploadDrawer ctx={ctx} canKind={canEdit} onClose={() => setUpload(false)} />}
    </div>
  );
}

/** Saves photos a few at a time, so a big batch never goes over the upload limit. */
async function saveInBatches(ctx: Ctx, items: { ref: GRef; url: string }[]) {
  for (let i = 0; i < items.length; i += BATCH) {
    const part = items.slice(i, i + BATCH);
    ctx.update((d) => { addPhotos(d, part); });
  }
}

/** One block, lot or slab: every photo, every detail, and adding or removing photos. */
function Detail({ ctx, item, canEdit, onClose }: { ctx: Ctx; item: Item; canEdit: boolean; onClose: () => void }) {
  const [view, setView] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [drop, setDrop] = useState<number | null>(null);
  const room = MAX_PHOTOS - item.photos.length;
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const urls: string[] = [];
    for (const f of Array.from(files).slice(0, room)) { try { urls.push(await readPhoto(f, 1400)); } catch {} }
    await saveInBatches(ctx, urls.map((url) => ({ ref: item.ref, url })));
    setBusy(false);
    ctx.say(`${urls.length} photo${urls.length === 1 ? "" : "s"} added to ${kindLabel(item.ref.kind).toLowerCase()} ${item.ref.no}`, "good");
  };
  return (
    <Drawer open wide title={item.title} sub={item.sub} onClose={onClose}
      footer={<>{canEdit && room > 0 && <PhotoButtons busy={busy} onFiles={add} />}<button className="btn btn-quiet" onClick={onClose}>Close</button>{room <= 0 && <span className="text-sm text-ink-3">{MAX_PHOTOS} photos is the most for one record.</span>}</>}>
      {item.photos.length ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {item.photos.map((p, i) => (
            <li key={`${p}-${i}`} className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-surface-2">
              <button className="h-full w-full" onClick={() => setView(i)} aria-label={`Open photo ${i + 1}`}><img src={fileSrc(p)} alt={`${item.title} photo ${i + 1}`} className="h-full w-full object-cover" /></button>
              {canEdit && (drop === i
                ? <span className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-1 rounded-lg bg-black/75 px-2 py-1 text-[0.75rem] text-white">Remove?<span className="flex gap-1"><button className="rounded bg-neg px-2 py-0.5" onClick={() => { ctx.update((d) => removePhoto(d, item.ref, i)); setDrop(null); }}>Yes</button><button className="rounded bg-white/20 px-2 py-0.5" onClick={() => setDrop(null)}>No</button></span></span>
                : <button className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1.5 text-white opacity-90" aria-label="Remove photo" onClick={() => setDrop(i)}><Trash2 size={13} /></button>)}
            </li>
          ))}
        </ul>
      ) : <div className="grid place-items-center rounded-2xl bg-surface-2 px-4 py-12 text-center text-ink-3"><ImagePlus size={24} /><p className="mt-2 text-[0.9rem]">No photo of {kindLabel(item.ref.kind).toLowerCase()} {item.ref.no} yet.{canEdit ? " Take one with the phone or choose from the computer." : ""}</p></div>}

      <dl className="mt-5 grid gap-x-6 gap-y-3 rounded-2xl bg-surface p-4 text-[0.9rem] sm:grid-cols-2">
        {item.facts.map(([k, v]) => <div key={k}><dt className="text-[0.76rem] text-ink-3">{k}</dt><dd className="mt-0.5">{v}</dd></div>)}
      </dl>
      {view !== null && item.photos[view] && <Lightbox photos={item.photos} at={view} title={item.title} onMove={setView} onClose={() => setView(null)} />}
    </Drawer>
  );
}

/** Camera on a phone, file picker on a PC. */
function PhotoButtons({ busy, onFiles }: { busy: boolean; onFiles: (f: FileList | null) => void }) {
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className="btn btn-primary" disabled={busy} onClick={() => cam.current?.click()}><Camera size={15} />{busy ? "Saving…" : "Take photo"}</button>
      <button className="btn btn-quiet" disabled={busy} onClick={() => pick.current?.click()}><ImagePlus size={15} />Choose photos</button>
      <input ref={cam} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
      <input ref={pick} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
    </>
  );
}

function Lightbox({ photos, at, title, onMove, onClose }: { photos: string[]; at: number; title: string; onMove: (i: number) => void; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowRight") onMove((at + 1) % photos.length); if (e.key === "ArrowLeft") onMove((at - 1 + photos.length) % photos.length); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [at, photos.length, onMove, onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/85 p-4" role="dialog" aria-modal="true" aria-label={`${title} photo ${at + 1}`} onClick={onClose}>
      <img src={fileSrc(photos[at])} alt={`${title} photo ${at + 1}`} className="max-h-[88vh] max-w-full rounded-xl object-contain" onClick={(e) => e.stopPropagation()} />
      <button className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white" aria-label="Close" onClick={onClose}><X size={18} /></button>
      {photos.length > 1 && <>
        <button className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/15 p-2 text-white" aria-label="Previous photo" onClick={(e) => { e.stopPropagation(); onMove((at - 1 + photos.length) % photos.length); }}><ChevronLeft size={20} /></button>
        <button className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/15 p-2 text-white" aria-label="Next photo" onClick={(e) => { e.stopPropagation(); onMove((at + 1) % photos.length); }}><ChevronRight size={20} /></button>
        <span className="num absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-white/15 px-3 py-1 text-[0.8rem] text-white">{at + 1} / {photos.length}</span>
      </>}
    </div>
  , document.body);
}

type Row = { key: string; name: string; url: string; ref: GRef | null };

/**
 * Adding photos: to one block, lot or slab picked by its number (on the phone: type or pick the number, then take
 * the photo), or many photos at once, each matched to its record by file name (MW-228.jpg, L-120.jpg, MW-228_03.jpg).
 */
function UploadDrawer({ ctx, canKind, onClose }: { ctx: Ctx; canKind: (k: GKind) => boolean; onClose: () => void }) {
  const ix = useMemo(() => indexOf(ctx.db), [ctx.db]);
  const allowed = ix.all.filter((r) => canKind(r.kind));
  const [mode, setMode] = useState<"one" | "many">("one");
  const [no, setNo] = useState("");
  const hit = no.trim() ? ix.find(no) : null;
  const okHit = hit && canKind(hit.kind) ? hit : null;
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const label = (r: GRef) => `${kindLabel(r.kind)} ${r.no}`;

  const readAll = async (files: FileList | null) => {
    const out: { name: string; url: string }[] = [];
    for (const f of Array.from(files ?? []).slice(0, 60)) { try { out.push({ name: f.name, url: await readPhoto(f, 1400) }); } catch {} }
    return out;
  };
  const addOne = async (files: FileList | null) => {
    if (!okHit) return setErr(no.trim() ? "No block, lot or slab with that number here." : "Type or pick the number first.");
    const room = MAX_PHOTOS - photosOf(ctx.db, okHit).length;
    if (room <= 0) return setErr(`${label(okHit)} already has ${MAX_PHOTOS} photos.`);
    setBusy(true); setErr("");
    const got = (await readAll(files)).slice(0, room);
    await saveInBatches(ctx, got.map((g) => ({ ref: okHit, url: g.url })));
    setBusy(false);
    if (got.length) ctx.say(`${got.length} photo${got.length === 1 ? "" : "s"} added to ${label(okHit)}`, "good");
  };
  const loadMany = async (files: FileList | null) => {
    setBusy(true); setErr("");
    const got = await readAll(files);
    setRows((x) => [...x, ...got.map((g, i) => { const m = matchFile(ix, g.name); return { key: `${Date.now()}-${i}`, name: g.name, url: g.url, ref: m && canKind(m.kind) ? m : null }; })]);
    setBusy(false);
  };
  const matched = rows.filter((r) => r.ref);
  const saveMany = async () => {
    if (!matched.length) return setErr("No photo is matched to a block, lot or slab yet.");
    setBusy(true);
    await saveInBatches(ctx, matched.map((r) => ({ ref: r.ref!, url: r.url })));
    setBusy(false);
    ctx.say(`${matched.length} photo${matched.length === 1 ? "" : "s"} added to the gallery`, "good");
    setRows((x) => x.filter((r) => !r.ref));
    if (matched.length === rows.length) onClose();
  };

  return (
    <Drawer open wide title="Add photos" sub="On the phone, use the camera; on a PC, choose the files." onClose={onClose}
      footer={mode === "one"
        ? <><PhotoButtons busy={busy} onFiles={addOne} /><button className="btn btn-quiet" onClick={onClose}>Done</button>{err && <span className="text-sm text-neg">{err}</span>}</>
        : <><button className="btn btn-primary" disabled={busy || !matched.length} onClick={saveMany}><Upload size={15} />{busy ? "Saving…" : `Save ${matched.length} photo${matched.length === 1 ? "" : "s"}`}</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}</>}>
      <Seg value={mode} onChange={(m) => { setMode(m); setErr(""); }} tabs={[{ key: "one", label: "One block, lot or slab" }, { key: "many", label: "Many photos at once" }]} />
      {mode === "one" ? (
        <div className="mt-5 space-y-4">
          <F label="Block, lot or slab no. *" hint={okHit ? <span className="text-accent">{label(okHit)} · {photosOf(ctx.db, okHit).length} photo{photosOf(ctx.db, okHit).length === 1 ? "" : "s"} so far</span> : no.trim() ? <span className="text-neg">Not found here. Check the number painted on the stone.</span> : "As painted on the stone or printed on its QR label, e.g. MW-228, L-120 or MW-228/03"}>
            <input className="field num uppercase" value={no} onChange={(e) => { setNo(e.target.value); setErr(""); }} list="gallery-nos" placeholder="MW-228" autoComplete="off" autoCapitalize="characters" />
            <datalist id="gallery-nos">{allowed.map((r) => <option key={`${r.kind}-${r.id}`} value={r.no}>{kindLabel(r.kind)}</option>)}</datalist>
          </F>
          {okHit && photosOf(ctx.db, okHit).length > 0 && (
            <div className="flex gap-2 overflow-x-auto">{photosOf(ctx.db, okHit).map((p, i) => <img key={i} src={fileSrc(p)} alt="" className="h-16 w-20 shrink-0 rounded-lg object-cover" />)}</div>
          )}
          <Note>Then press <b>Take photo</b> to use the phone&apos;s camera, or <b>Choose photos</b> to pick from the gallery or the computer. The photos go straight onto that record.</Note>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          <Note>Name each photo after its number and choose them together: <b>MW-228.jpg</b> for a block, <b>L-120.jpg</b> for a lot, <b>MW-228_03.jpg</b> for slab MW-228/03. More photos of the same one: <b>MW-228 (2).jpg</b>. A photo that doesn&apos;t match can be matched by hand below.</Note>
          <label className="btn btn-quiet cursor-pointer"><ImagePlus size={15} />{busy ? "Reading…" : rows.length ? "Add more photos" : "Choose photos"}<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { loadMany(e.target.files); e.target.value = ""; }} /></label>
          {rows.length > 0 && (
            <ul className="divide-y divide-surface-2 rounded-2xl bg-surface">
              {rows.map((r) => (
                <li key={r.key} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <img src={r.url} alt="" className="h-12 w-16 shrink-0 rounded-lg object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[0.86rem]">{r.name}</div>
                    <div className={`text-[0.8rem] ${r.ref ? "text-accent" : "text-neg"}`}>{r.ref ? `→ ${label(r.ref)}` : "No match"}</div>
                  </div>
                  <div className="w-52">
                    <Pick align="right" placeholder={r.ref ? "Change" : "Match by hand"} search="Type a number…" empty="No match" onPick={(v) => { const ref = allowed.find((a) => `${a.kind}:${a.id}` === v) ?? null; setRows((x) => x.map((y) => (y.key === r.key ? { ...y, ref } : y))); }}
                      options={allowed.map((a) => ({ v: `${a.kind}:${a.id}`, l: a.no, sub: kindLabel(a.kind), find: `${a.no} ${kindLabel(a.kind)}` }))} />
                  </div>
                  <button className="text-ink-3 hover:text-neg" aria-label="Leave this photo out" onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}><X size={16} /></button>
                </li>
              ))}
            </ul>
          )}
          {rows.length > 0 && <p className="text-[0.84rem] text-ink-3">{matched.length} of {rows.length} matched.</p>}
        </div>
      )}
    </Drawer>
  );
}
