"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Palette, RotateCcw } from "lucide-react";
import { n0, n2 } from "@/lib/stone/calc";
import { AXIS_LABEL, COMPARE_ANGLES, cut, DEFAULT_CUT, keptAxis, slabOffset, type Axis, type CutInput } from "@/lib/stone/cutplan";
import { faceGeo, FACES, faceSources, makeSolid, straighten, type Pic, type Solid } from "@/lib/stone/blockphotos";
import { BEDDING_LABEL, defaultTex, fromHex, NORMAL, paintPlane, paletteOf, PATTERN_LABEL, seedOf, toHex, type Bedding, type Pattern, type TexParams } from "@/lib/stone/stonetex";
import type { Block, BlockPhotos as Photos, FaceKey, StoneType } from "@/lib/stone/types";
import BlockPhotos from "./BlockPhotos";
import { fileSrc } from "./files";
import type { Ctx } from "./StoneApp";
import { DimIn, DimUnitPick, F, Note, NumIn, Seg, Sel, Stat, dimText, useDimUnit, type DimUnit } from "./ui";

type V3 = [number, number, number];
type View = "block" | "slab" | "book";
const STONES: StoneType[] = ["marble", "granite", "sandstone", "quartzite", "onyx", "other"];
const AX: Axis[] = ["l", "w", "h"];
const unit = (a: Axis): V3 => (a === "l" ? [1, 0, 0] : a === "w" ? [0, 1, 0] : [0, 0, 1]);
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Colours any flat cut through the block: from its real photos, or from the estimated look. Keeps what it painted. */
type Painter = { real: boolean; paint: (o: V3, du: V3, dv: V3, w: number, h: number) => Uint8ClampedArray; kept: Map<string, HTMLCanvasElement> };
function tileOf(p: Painter, o: V3, du: V3, dv: V3, w: number, h: number): HTMLCanvasElement {
  const key = [o, du, dv, [w, h]].map((v) => v.map((x) => x.toFixed(1)).join()).join(" ");
  let t = p.kept.get(key);
  if (!t) {
    t = document.createElement("canvas");
    t.width = w; t.height = h;
    t.getContext("2d")!.putImageData(new ImageData(Uint8ClampedArray.from(p.paint(o, du, dv, w, h)), w, h), 0, 0);
    if (p.kept.size > 40) p.kept.delete(p.kept.keys().next().value!);
    p.kept.set(key, t);
  }
  return t;
}

/** A photo's pixels, read once per photo. */
const PICS = new Map<string, Promise<Pic>>();
function readPic(src: string): Promise<Pic> {
  let p = PICS.get(src);
  if (!p) {
    p = new Promise<Pic>((res, rej) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onerror = () => { PICS.delete(src); rej(new Error("photo")); };
      img.onload = () => {
        const k = Math.min(1, 1800 / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.max(2, Math.round(img.width * k)); c.height = Math.max(2, Math.round(img.height * k));
        const g = c.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, c.width, c.height);
        res({ data: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height });
      };
      img.src = fileSrc(src);
    });
    if (PICS.size > 12) PICS.delete(PICS.keys().next().value!);
    PICS.set(src, p);
  }
  return p;
}

/**
 * Inventory → Cut planner: pick a block (or type a size), choose how it is cut, and see how many slabs it gives,
 * their size, the waste, and an estimate of what the slab faces will look like. Square and leaning cuts.
 */
export default function CutPlanner({ ctx }: { ctx: Ctx }) {
  const { db } = ctx;
  const [u, setU] = useDimUnit();
  const sized = db.blocks.filter((b) => b.l > 0 && b.w > 0 && b.h > 0 && b.status !== "sold" && b.status !== "written_off");
  const jobBlocks = (db.jobwork ?? []).flatMap((o) => o.blocks.filter((b) => b.l > 0 && b.w > 0 && b.h > 0 && (b.status === "in_yard" || b.status === "expected")).map((b) => ({ ...b, order: o.no })));
  const [src, setSrc] = useState<string>(sized[0]?.id ?? jobBlocks[0]?.id ?? "");
  const block: Block | undefined = sized.find((b) => b.id === src);
  const jb = jobBlocks.find((b) => b.id === src);
  const [dims, setDims] = useState({ l: 300, w: 180, h: 160 });
  const [stone, setStone] = useState<StoneType>("marble");
  useEffect(() => {
    const b = block ?? jb;
    if (b) { setDims({ l: b.l, w: b.w, h: b.h }); setStone(b.stoneType); }
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps

  const [c, setC] = useState(DEFAULT_CUT);
  const input: CutInput = { ...dims, ...c };
  const r = useMemo(() => cut(input), [JSON.stringify(input)]); // eslint-disable-line react-hooks/exhaustive-deps
  const others = AX.filter((a) => a !== c.across);
  const tilt = others.includes(c.tiltWith) ? c.tiltWith : others.includes("h") ? "h" : others[0];

  const seed = seedOf(src || `${dims.l}x${dims.w}x${dims.h}`);
  const [tex, setTex] = useState<TexParams>(() => defaultTex(stone, seed));
  useEffect(() => { setTex((t) => ({ ...defaultTex(stone, seed), ...(t.seed === seed && t.pattern === defaultTex(stone, seed).pattern ? { base: t.base, vein: t.vein, accent: t.accent } : {}) })); }, [stone, seed]);
  const [look, setLook] = useState(false);
  const [view, setView] = useState<View>("block");
  const [slabNo, setSlabNo] = useState(0);
  const slabN = Math.min(slabNo, Math.max(0, r.slabs - 1));
  const [book, setBook] = useState<2 | 4>(2);

  const photo = (block?.photos ?? jb?.photos ?? [])[0];
  const fromPhoto = () => {
    if (!photo) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const k = Math.min(1, 160 / Math.max(img.width, img.height));
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k));
      const g = cv.getContext("2d")!;
      g.drawImage(img, 0, 0, cv.width, cv.height);
      const p = paletteOf(g.getImageData(0, 0, cv.width, cv.height).data);
      if (p) { setTex((t) => ({ ...t, ...p })); ctx.say("Colours taken from the block photo", "good"); }
    };
    img.onerror = () => ctx.say("Could not read the block photo", "neg");
    img.src = fileSrc(photo);
  };

  // ── Real photos: saved on the block when it may be edited, otherwise kept on this screen ──
  const canSave = block ? ctx.edit(block.source === "own_mine" ? "quarry" : "blocks") : jb ? ctx.edit("jobwork") : false;
  const [loose, setLoose] = useState<{ src: string; p: Photos }>({ src: "", p: {} });
  const photos: Photos | undefined = loose.src === src && Object.keys(loose.p).length ? loose.p : block?.cutPhotos ?? jb?.cutPhotos;
  const savePhotos = (p: Photos) => {
    setReal(true);
    if (!canSave) { setLoose({ src, p }); return; }
    ctx.update((d) => {
      const b = block ? d.blocks.find((x) => x.id === src) : (d.jobwork ?? []).flatMap((o) => o.blocks).find((x) => x.id === src);
      if (b) b.cutPhotos = p;
    });
  };
  const [pics, setPics] = useState<Partial<Record<FaceKey, Pic>>>({});
  const picsKey = JSON.stringify([faceSources(photos), dims]);
  useEffect(() => {
    let live = true;
    const from = faceSources(photos);
    const keys = FACES.filter((f) => from[f]);
    if (!keys.length || !(dims.l > 0 && dims.w > 0 && dims.h > 0)) { setPics({}); return; }
    const id = setTimeout(async () => {
      const out: Partial<Record<FaceKey, Pic>> = {};
      let failed = false;
      await Promise.all(keys.map(async (f) => {
        const g = faceGeo(f, dims);
        try { out[f] = straighten(await readPic(from[f]!.src), from[f]!.quad, Math.hypot(...g.du), Math.hypot(...g.dv)); } catch { failed = true; }
      }));
      if (!live) return;
      setPics(out);
      if (failed) ctx.say("Could not read the block photo", "neg");
    }, 60);
    return () => { live = false; clearTimeout(id); };
  }, [picsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [real, setReal] = useState(true);
  const [veins, setVeins] = useState<"auto" | "none" | Bedding>("auto");
  const solid: Solid | null = useMemo(() => makeSolid(pics, dims, seed, veins === "auto" || veins === "none" ? veins : NORMAL[veins]), [pics, seed, veins]); // eslint-disable-line react-hooks/exhaustive-deps
  const fromPhotos = real && !!solid;
  const painter: Painter = useMemo(() => ({ real: fromPhotos, kept: new Map(), paint: fromPhotos ? solid!.paint : (o, du, dv, w, h) => paintPlane(tex, o, du, dv, w, h) }), [fromPhotos, solid, JSON.stringify(tex)]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Block view: whole or cut open at the highlighted slab, turned by dragging ──
  const [open, setOpen] = useState(false);
  const [turned, setTurned] = useState<Cam | null>(null);
  useEffect(() => { setTurned(null); }, [open, c.across, tilt]);
  const drag = useRef<{ x: number; y: number; cam: Cam } | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const geo = useMemo(() => geometry({ ...input, tiltWith: tilt }), [JSON.stringify(input), tilt]); // eslint-disable-line react-hooks/exhaustive-deps
  const cutOpen = open && r.slabs > 0;
  const cam = turned ?? camFor(geo, cutOpen);
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const id = setTimeout(() => {
      if (view === "block") drawBlock(cv, geo, painter, slabN, r.slabs, cam, cutOpen);
      else drawSlab(cv, geo, painter, slabN, view === "book" ? book : 1);
    }, drag.current ? 0 : 30);
    return () => clearTimeout(id);
  }, [view, geo, painter, slabN, book, r.slabs, cutOpen, cam.yaw, cam.up]); // eslint-disable-line react-hooks/exhaustive-deps

  const download = () => {
    const cv = canvas.current;
    if (!cv) return;
    const out = document.createElement("canvas");
    out.width = cv.width; out.height = cv.height + 34;
    const g = out.getContext("2d")!;
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, out.width, out.height);
    g.drawImage(cv, 0, 0);
    g.fillStyle = "#555"; g.font = "13px sans-serif";
    const name = block ? `Block ${block.no} · ${block.variety}` : jb ? `Block ${jb.no}` : "Block";
    g.fillText(`${name} · ${input.angle}° cut · ${n2(r.slabA)} × ${n2(r.slabB)} cm · ${fromPhotos ? "Simulated from photos of the block" : "Simulated preview, not a photo"}`, 10, cv.height + 22);
    const a = document.createElement("a");
    a.href = out.toDataURL("image/png");
    a.download = `cut-preview-${(block?.no ?? jb?.no ?? "block").replace(/[^\w-]+/g, "-")}-${input.angle}deg.png`;
    a.click();
  };

  const opts = [
    ...sized.map((b) => ({ v: b.id, l: `${b.no} · ${b.variety} · ${b.l} × ${b.w} × ${b.h} cm` })),
    ...jobBlocks.map((b) => ({ v: b.id, l: `${b.no} · job work ${b.order} · ${b.l} × ${b.w} × ${b.h} cm` })),
  ];
  const typed = !block && !jb;

  return (
    <div className="space-y-6">
      <p className="max-w-[70ch] text-ink-2">
        See what a block gives before it goes to the saw: slab count, slab size and waste for a square cut or a leaning one,
        and a preview of the slab faces to show the buyer.
      </p>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <section className="space-y-4 rounded-2xl bg-surface p-4 sm:p-5">
          <div data-tour="size"><F label="Block">
            <Sel value={src} onChange={setSrc} options={opts} placeholder="Type a size instead" />
          </F></div>
          <div>
            <div className="mb-1 flex items-center gap-2">
              <span className="text-[0.82rem] font-medium text-ink-2">Size{typed ? "" : " (from the block)"}</span>
              <span className="ml-auto"><DimUnitPick unit={u} onChange={setU} /></span>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <F label="Length"><DimIn unit={u} value={dims.l} onChange={(v) => { setSrc(""); setDims((d) => ({ ...d, l: v })); }} /></F>
              <F label="Width"><DimIn unit={u} value={dims.w} onChange={(v) => { setSrc(""); setDims((d) => ({ ...d, w: v })); }} /></F>
              <F label="Height"><DimIn unit={u} value={dims.h} onChange={(v) => { setSrc(""); setDims((d) => ({ ...d, h: v })); }} /></F>
            </div>
          </div>
          <F label="Stone"><Sel value={stone} onChange={(v) => setStone(v as StoneType)} options={STONES.map((s) => ({ v: s, l: s[0].toUpperCase() + s.slice(1) }))} /></F>
          <div className="grid grid-cols-2 gap-2">
            <F label="Slabs cut across the" hint="A gang saw usually cuts across the width">
              <Sel value={c.across} onChange={(v) => setC((x) => ({ ...x, across: v as Axis, tiltWith: AX.find((a) => a !== v && a === "h") ?? AX.find((a) => a !== v)! }))} options={AX.map((a) => ({ v: a, l: AXIS_LABEL[a] }))} />
            </F>
            <F label="Cut leans along the" hint={`Slabs keep the block's ${AXIS_LABEL[keptAxis(c.across, tilt)]}`}>
              <Sel value={tilt} onChange={(v) => setC((x) => ({ ...x, tiltWith: v as Axis }))} options={others.map((a) => ({ v: a, l: AXIS_LABEL[a] }))} />
            </F>
          </div>
          <F label={`Cut angle: ${c.angle}°`} hint="90° is a square cut. A smaller angle leans the cut and makes taller slabs.">
            <input type="range" min={30} max={90} step={1} value={c.angle} onChange={(e) => setC((x) => ({ ...x, angle: Number(e.target.value) }))} className="w-full accent-[var(--accent)]" />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {COMPARE_ANGLES.map((a) => <button key={a} type="button" className="chip !px-2.5 !py-1 text-[0.78rem]" data-on={c.angle === a} onClick={() => setC((x) => ({ ...x, angle: a }))}>{a}°</button>)}
            </div>
          </F>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <F label="Slab thickness"><NumIn value={c.thicknessMm} onChange={(v) => setC((x) => ({ ...x, thicknessMm: v }))} suffix="mm" /></F>
            <F label="Blade cut"><NumIn value={c.kerfMm} onChange={(v) => setC((x) => ({ ...x, kerfMm: v }))} suffix="mm" /></F>
            <F label="Dressing"><NumIn value={c.trimCm} onChange={(v) => setC((x) => ({ ...x, trimCm: v }))} suffix="cm" /></F>
          </div>
        </section>

        <section className="min-w-0 space-y-4">
          <div data-tour="result" className="stats grid grid-cols-2 lg:grid-cols-4 lg:gap-3">
            <Stat label="Full slabs" value={n0(r.slabs)} sub={r.tapered ? `+ ${r.tapered} tapered off-cut pieces` : "No tapered pieces"} />
            <Stat label="Slab size" value={pair(r.slabA, r.slabB, u)} sub={`${n2(r.slabSqft)} sq ft each`} />
            <Stat label="Total sq ft" value={n0(r.sqft)} sub={`${n2(r.sqm)} m² of slabs`} />
            <Stat label="Stone used" value={`${n0(r.usedPct)}%`} sub={`Blade ${n0(r.kerfPct)}% · waste ${n0(r.wastePct)}%`} tone={r.wastePct > 35 ? "warn" : undefined} />
          </div>
          {!r.ok && <Note tone="warn">At this angle the block is too short along the {AXIS_LABEL[c.across]} for even one full slab. Try a squarer cut or cut across another side.</Note>}

          <BlockPhotos photos={photos} pics={pics} existing={block?.photos ?? jb?.photos ?? []} saved={canSave} onChange={savePhotos} say={ctx.say} />

          <div className="rounded-2xl bg-surface p-3 sm:p-4">
            <div data-tour="preview" className="mb-3 flex flex-wrap items-center gap-2">
              <Seg tabs={[{ key: "block" as View, label: "Block" }, { key: "slab" as View, label: "Slab face" }, { key: "book" as View, label: "Book-match" }]} value={view} onChange={setView} />
              {view === "block" && r.slabs > 0 && <Seg tabs={[{ key: "whole", label: "Whole" }, { key: "open", label: "Cut open" }]} value={open ? "open" : "whole"} onChange={(k) => { setOpen(k === "open"); if (k === "open" && slabN === 0) setSlabNo(Math.floor(r.slabs / 2)); }} />}
              {view === "book" && <Seg tabs={[{ key: "2", label: "2 slabs" }, { key: "4", label: "4 slabs" }]} value={String(book)} onChange={(k) => setBook(k === "4" ? 4 : 2)} />}
              <div className="ml-auto flex gap-2">
                <button className="btn btn-quiet btn-sm" onClick={() => setLook((x) => !x)} aria-expanded={look}><Palette size={15} />Look</button>
                <button className="btn btn-quiet btn-sm" onClick={download}><Download size={15} />Download image</button>
              </div>
            </div>
            {look && solid && (
              <div className="mb-4 grid gap-3 rounded-xl bg-ground p-3 sm:grid-cols-2">
                <F label="Picture made from" box><Seg tabs={[{ key: "real", label: "Block photos" }, { key: "est", label: "Estimated look" }]} value={real ? "real" : "est"} onChange={(k) => setReal(k === "real")} /></F>
                {real && <F label="Veins run inside" hint="Change it if the inside does not look right"><Sel value={veins} onChange={(v) => setVeins(v as typeof veins)} options={[{ v: "auto", l: "As read from the photos" }, ...(Object.keys(BEDDING_LABEL) as Bedding[]).map((k) => ({ v: k, l: BEDDING_LABEL[k] })), { v: "none", l: "No veins (granite)" }]} /></F>}
              </div>
            )}
            {look && !fromPhotos && (
              <div className="mb-4 grid gap-3 rounded-xl bg-ground p-3 sm:grid-cols-2 lg:grid-cols-3">
                <F label="Pattern"><Sel value={tex.pattern} onChange={(v) => setTex((t) => ({ ...t, pattern: v as Pattern }))} options={(Object.keys(PATTERN_LABEL) as Pattern[]).map((k) => ({ v: k, l: PATTERN_LABEL[k] }))} /></F>
                <F label="Veins lie" hint="As seen on the block"><Sel value={tex.bedding} onChange={(v) => setTex((t) => ({ ...t, bedding: v as Bedding }))} options={(Object.keys(BEDDING_LABEL) as Bedding[]).map((k) => ({ v: k, l: BEDDING_LABEL[k] }))} /></F>
                <F label="Colours" box>
                  <div className="flex items-center gap-2">
                    {(["base", "vein", "accent"] as const).map((k) => (
                      <label key={k} className="flex flex-col items-center gap-0.5 text-[0.72rem] text-ink-3">
                        <input type="color" value={toHex(tex[k])} onChange={(e) => setTex((t) => ({ ...t, [k]: fromHex(e.target.value) }))} className="h-8 w-10 cursor-pointer rounded border border-surface-3 bg-transparent" aria-label={k === "base" ? "Base colour" : k === "vein" ? "Vein colour" : "Second colour"} />
                        {k === "base" ? "Base" : k === "vein" ? "Veins" : "Clouds"}
                      </label>
                    ))}
                    {photo && <button className="btn btn-quiet btn-sm ml-1" onClick={fromPhoto}>From block photo</button>}
                  </div>
                </F>
                <F label={`Vein spacing: ${n0(tex.spacing)} cm`}><input type="range" min={tex.pattern === "speckled" ? 0.4 : 3} max={tex.pattern === "speckled" ? 4 : 60} step={tex.pattern === "speckled" ? 0.1 : 1} value={tex.spacing} onChange={(e) => setTex((t) => ({ ...t, spacing: Number(e.target.value) }))} className="w-full" /></F>
                <F label={`Vein strength: ${Math.round(tex.strength * 100)}%`}><input type="range" min={0} max={1} step={0.05} value={tex.strength} onChange={(e) => setTex((t) => ({ ...t, strength: Number(e.target.value) }))} className="w-full" /></F>
                <F label="Another block of the same look" box><button className="btn btn-quiet btn-sm" onClick={() => setTex((t) => ({ ...t, seed: (t.seed * 1103515245 + 12345) >>> 0 }))}>Shuffle the veins</button></F>
              </div>
            )}
            <div className="grid place-items-center overflow-hidden rounded-xl bg-ground p-2">
              <canvas ref={canvas} className={`h-auto max-w-full ${view === "block" ? "cursor-grab touch-pan-y active:cursor-grabbing" : ""}`}
                onPointerDown={(e) => { if (view !== "block") return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, cam }; }}
                onPointerMove={(e) => { const g = drag.current; if (g) setTurned({ yaw: g.cam.yaw - (e.clientX - g.x) * 0.5, up: Math.max(-20, Math.min(80, g.cam.up + (e.clientY - g.y) * 0.4)) }); }}
                onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
            </div>
            {view !== "block" && r.slabs > 1 && (
              <F label={`Slab ${slabN + 1} of ${r.slabs}`}>
                <input type="range" min={0} max={r.slabs - 1} value={slabN} onChange={(e) => setSlabNo(Number(e.target.value))} className="w-full" />
              </F>
            )}
            {view === "block" && r.slabs > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[0.8rem] text-ink-3">
                <span>Drag the block to turn it.</span>
                {turned && <button type="button" className="inline-flex items-center gap-1 font-medium text-ink-2 hover:text-ink" onClick={() => setTurned(null)}><RotateCcw size={13} />Turn back</button>}
                <span>Lines on the block show where the saw cuts{r.slabs > 15 ? " (every few cuts drawn)" : ""}.</span>
                <label className="flex items-center gap-2">{open ? "Open at slab" : "Highlight slab"} <input type="range" min={0} max={Math.max(0, r.slabs - 1)} value={slabN} onChange={(e) => setSlabNo(Number(e.target.value))} /> <span className="num">{slabN + 1}</span></label>
              </div>
            )}
            <p className="mt-3 text-[0.8rem] text-ink-3">
              {fromPhotos
                ? "The outside is your photos. The inside is worked out by following the veins in from them, so slabs near a photographed surface are closest to the truth and deeper ones will differ more. Slab count, size and waste are exact for the size entered."
                : "Simulated preview from the stone type, colours and vein direction. Nobody can see inside a block, so real slabs will differ; slab count, size and waste are exact for the size entered."}
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl bg-surface">
            <table className="w-full text-[0.88rem]">
              <thead><tr className="whitespace-nowrap text-left text-ink-3"><th className="px-4 py-2.5 font-medium">Cut angle</th><th className="px-3 py-2.5 text-right font-medium">Full slabs</th><th className="px-3 py-2.5 text-right font-medium">Slab size</th><th className="px-3 py-2.5 text-right font-medium">Total sq ft</th><th className="px-3 py-2.5 text-right font-medium">Stone used</th><th className="px-4 py-2.5 text-right font-medium">vs square cut</th></tr></thead>
              <tbody>
                {[...new Set([...COMPARE_ANGLES, c.angle])].sort((a, b) => b - a).map((a) => {
                  const x = cut({ ...input, tiltWith: tilt, angle: a });
                  const sq = cut({ ...input, tiltWith: tilt, angle: 90 });
                  return (
                    <tr key={a} className={`border-t border-surface-2 ${a === c.angle ? "bg-accent-soft" : ""}`}>
                      <td className="whitespace-nowrap px-4 py-2"><button className="font-medium hover:underline" onClick={() => setC((p) => ({ ...p, angle: a }))}>{a}°{a === 90 ? " (square)" : ""}</button></td>
                      <td className="num px-3 py-2 text-right">{n0(x.slabs)}</td>
                      <td className="num whitespace-nowrap px-3 py-2 text-right">{pair(x.slabA, x.slabB, u)}</td>
                      <td className="num px-3 py-2 text-right">{n0(x.sqft)}</td>
                      <td className="num px-3 py-2 text-right">{n0(x.usedPct)}%</td>
                      <td className="num px-4 py-2 text-right">{a === 90 || !sq.sqft ? "—" : `${n0(((x.sqft - sq.sqft) / sq.sqft) * 100)}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

/** Two sizes written once with their unit: "258 × 139 cm". */
const pair = (a: number, b: number, u: DimUnit) => `${dimText(a, u).replace(/ (cm|in|ft)$/, "")} × ${dimText(b, u)}`;

// ─── geometry of the cuts in block coordinates (cm): x along length, y across width, z up height ───

type Geo = { L: number; W: number; H: number; eS: V3; eB: V3; eA: V3; d: V3; nrm: V3; trim: number; Slen: number; Blen: number; Alen: number; slabB: number; ang: number; inp: CutInput };

function geometry(i: CutInput): Geo {
  const tilt = i.tiltWith;
  const eS = unit(i.across), eB = unit(tilt), eA = unit(keptAxis(i.across, tilt));
  const ang = (Math.min(90, Math.max(5, i.angle)) * Math.PI) / 180;
  const d = add(mul(eS, Math.cos(ang)), mul(eB, Math.sin(ang))); // up the slab face
  const nrm = add(mul(eS, Math.sin(ang)), mul(eB, -Math.cos(ang)));
  const len = (e: V3) => dot(e, [i.l, i.w, i.h]) - 2 * i.trimCm;
  const Blen = len(eB);
  return { L: i.l, W: i.w, H: i.h, eS, eB, eA, d, nrm, trim: i.trimCm, Slen: len(eS), Blen, Alen: len(eA), slabB: Blen / Math.sin(ang), ang, inp: i };
}

/** Bottom corner of slab n's face, block coordinates. */
const slabOrigin = (g: Geo, n: number): V3 => add(add(mul(g.eS, slabOffset(g.inp, n)), mul(g.eB, g.trim)), mul(g.eA, g.trim));

function drawSlab(cv: HTMLCanvasElement, g: Geo, p: Painter, n: number, copies: 1 | 2 | 4) {
  const maxW = copies === 1 ? 640 : 760, maxH = 420;
  const aspect = g.Alen / g.slabB;
  const cols = copies === 1 ? 1 : 2, rows = copies === 4 ? 2 : 1;
  let w = maxW / cols, h = w / aspect;
  if (h * rows > maxH) { h = maxH / rows; w = h * aspect; }
  w = Math.max(40, Math.round(w)); h = Math.max(40, Math.round(h));
  // The estimated look is painted at a lower resolution, then scaled up: it looks the same and stays quick.
  const k = p.real ? Math.min(2, 1000 / Math.max(w, h)) : Math.min(1, 300 / Math.max(w, h));
  const pw = Math.max(20, Math.round(w * k)), ph = Math.max(20, Math.round(h * k));
  const { o, du, dv } = slabFace(g, n);
  const tile = tileOf(p, o, du, dv, pw, ph);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(w * cols * dpr); cv.height = Math.round(h * rows * dpr);
  cv.style.width = `${w * cols}px`;
  const c = cv.getContext("2d")!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.imageSmoothingEnabled = true;
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    c.save();
    // Book-matching: each neighbour is the mirror image of the one beside it.
    c.translate(q * w + (q % 2 ? w : 0), r * h + (r % 2 ? h : 0));
    c.scale(q % 2 ? -1 : 1, r % 2 ? -1 : 1);
    c.drawImage(tile, 0, 0, w, h);
    c.restore();
  }
  if (copies > 1) {
    c.strokeStyle = "rgba(0,0,0,0.25)"; c.lineWidth = 1;
    for (let q = 1; q < cols; q++) { c.beginPath(); c.moveTo(q * w, 0); c.lineTo(q * w, h * rows); c.stroke(); }
    for (let r = 1; r < rows; r++) { c.beginPath(); c.moveTo(0, r * h); c.lineTo(w * cols, r * h); c.stroke(); }
  }
}

/** Slab n's face as seen from the side the saw has opened: top left corner, side to the right, side down. */
function slabFace(g: Geo, n: number): { o: V3; du: V3; dv: V3 } {
  const top = add(slabOrigin(g, n), mul(g.d, g.slabB));
  const flip = dot(cross(g.nrm, g.d), g.eA) < 0;
  return { o: flip ? add(top, mul(g.eA, g.Alen)) : top, du: mul(g.eA, flip ? -g.Alen : g.Alen), dv: mul(g.d, -g.slabB) };
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Where the block is looked at from, degrees: round it (90 = straight at the front) and above it. */
type Cam = { yaw: number; up: number };
const toEye = (c: Cam): V3 => { const y = (c.yaw * Math.PI) / 180, e = (c.up * Math.PI) / 180; return [Math.cos(e) * Math.cos(y), Math.cos(e) * Math.sin(y), Math.sin(e)]; };
/** The usual corner view; cut open, the first view from which the cut face shows well. */
function camFor(g: Geo, open: boolean): Cam {
  const usual: Cam = { yaw: 58, up: 28 };
  if (!open) return usual;
  let best = usual, top = -2;
  for (const c of [usual, { yaw: 66, up: 14 }, { yaw: 32, up: 20 }, { yaw: 58, up: 50 }, { yaw: -32, up: 24 }, { yaw: 212, up: 24 }, { yaw: 238, up: 40 }]) {
    const see = dot(g.nrm, toEye(c));
    if (see >= 0.42) return c;
    if (see > top) { top = see; best = c; }
  }
  return best;
}

/** Part of a flat shape on the kept side of a cut (n · p ≤ c). */
function clip(poly: V3[], n: V3, c: number): V3[] {
  const out: V3[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], fa = dot(a, n) - c, fb = dot(b, n) - c;
    if (fa <= 1e-6) out.push(a);
    if ((fa < -1e-6 && fb > 1e-6) || (fa > 1e-6 && fb < -1e-6)) out.push(add(a, mul(add(b, mul(a, -1)), fa / (fa - fb))));
  });
  return out;
}

function drawBlock(cv: HTMLCanvasElement, g: Geo, p: Painter, hi: number, slabs: number, cam: Cam, open: boolean) {
  const { L, W, H } = g;
  const eye = toEye(cam), ya = (cam.yaw * Math.PI) / 180, el = (cam.up * Math.PI) / 180;
  const right: V3 = [Math.sin(ya), -Math.cos(ya), 0];
  const down: V3 = [Math.sin(el) * Math.cos(ya), Math.sin(el) * Math.sin(ya), -Math.cos(el)];
  const diag = Math.hypot(L, W), cw = 640, span = H + diag * 0.62;
  const s = Math.min((cw - 24) / diag, 430 / span), ch = Math.round(span * s + 24);
  const mid: V3 = [L / 2, W / 2, H / 2];
  const P = (q: V3): [number, number] => { const v = add(q, mul(mid, -1)); return [cw / 2 + dot(v, right) * s, ch / 2 + dot(v, down) * s]; };
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
  cv.style.width = `${cw}px`;
  const c = cv.getContext("2d")!;
  const path = (poly: V3[]) => { c.beginPath(); poly.forEach((q, i) => { const [x, y] = P(q); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.closePath(); };
  const flat = () => c.setTransform(dpr, 0, 0, dpr, 0, 0);
  /** A painted rectangle (corner, two sides) laid on the block, showing only the part inside `poly`. */
  const lay = (t: HTMLCanvasElement, o: V3, du: V3, dv: V3, poly: V3[], shade: number) => {
    const a = P(o), b = P(add(o, du)), d = P(add(o, dv));
    c.save();
    flat(); path(poly); c.clip();
    c.transform((b[0] - a[0]) / t.width, (b[1] - a[1]) / t.width, (d[0] - a[0]) / t.height, (d[1] - a[1]) / t.height, a[0], a[1]);
    c.drawImage(t, 0, 0);
    flat();
    if (shade < 1) { c.fillStyle = `rgba(0,0,0,${1 - shade})`; path(poly); c.fill(); }
    c.restore();
  };
  flat();
  c.clearRect(0, 0, cw, ch);

  const at = (n: number) => dot(slabOrigin(g, n), g.nrm);
  const cutAt = open ? at(hi) : Infinity;
  const size = (a: number, b: number, px: number) => { const k = px / Math.max(a, b); return [Math.max(8, Math.round(a * k)), Math.max(8, Math.round(b * k))]; };
  const faces = FACES.map((f) => {
    const q = faceGeo(f, { l: L, w: W, h: H });
    const full: V3[] = [q.o, add(q.o, q.du), add(add(q.o, q.du), q.dv), add(q.o, q.dv)];
    return { ...q, full, poly: open ? clip(full, g.nrm, cutAt) : full, seen: dot(q.n, eye) > 0.001 };
  });
  // What the saw has taken away stays as a faint outline.
  if (open) {
    c.strokeStyle = "rgba(90,90,90,0.45)"; c.lineWidth = 1; c.setLineDash([4, 4]);
    for (const f of faces) if (f.seen) { path(f.full); c.stroke(); }
    c.setLineDash([]);
  }
  for (const f of faces) {
    if (!f.seen || f.poly.length < 3) continue;
    const [w, h] = size(Math.hypot(...f.du), Math.hypot(...f.dv), p.real ? 620 : 150);
    const light = 0.8 + 0.2 * Math.max(0, f.n[2]) + 0.1 * Math.max(0, f.n[1]);
    lay(tileOf(p, f.o, f.du, f.dv, w, h), f.o, f.du, f.dv, f.poly, p.real ? 0.5 + light / 2 : light);
  }
  const acc = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#b45309";
  // Saw cuts: where each cutting plane meets the faces in view.
  if (slabs > 0) {
    const gap = (slabOffset(g.inp, 1) - slabOffset(g.inp, 0)) * s;
    const every = Math.max(1, Math.ceil(slabs / 30), Math.ceil(9 / gap)); // closer lines would run into each other
    const stroke = (n: number, color: string, wdt: number) => {
      const k = at(n);
      c.strokeStyle = color; c.lineWidth = wdt;
      for (const f of faces) if (f.seen) {
        const pts: V3[] = [];
        f.full.forEach((a, i) => {
          const b = f.full[(i + 1) % 4], fa = dot(a, g.nrm) - k, fb = dot(b, g.nrm) - k;
          if ((fa <= 0 && fb > 0) || (fa > 0 && fb <= 0)) pts.push(add(a, mul(add(b, mul(a, -1)), fa / (fa - fb))));
        });
        if (pts.length >= 2) { const [x1, y1] = P(pts[0]), [x2, y2] = P(pts[1]); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
      }
    };
    for (let n = 0; n < (open ? hi : slabs); n += every) stroke(n, p.real ? "rgba(20,20,20,0.28)" : "rgba(20,20,20,0.35)", 0.8);
    if (!open) stroke(Math.min(hi, slabs - 1), acc, 2.2);
  }
  c.strokeStyle = "rgba(0,0,0,0.55)"; c.lineWidth = 1;
  for (const f of faces) if (f.seen && f.poly.length > 2) { path(f.poly); c.stroke(); }
  // The opened face: the whole cross-section of the block at this cut, full slab or not.
  if (open && dot(g.nrm, eye) > 0.001) {
    const pts: V3[] = [];
    for (const f of faces) f.full.forEach((a, i) => {
      const b = f.full[(i + 1) % 4], fa = dot(a, g.nrm) - cutAt, fb = dot(b, g.nrm) - cutAt;
      if ((fa <= 0 && fb >= 0 && fa !== fb) || (fa >= 0 && fb <= 0 && fa !== fb)) pts.push(add(a, mul(add(b, mul(a, -1)), fa / (fa - fb))));
    });
    if (pts.length > 2) {
      const face = slabFace(g, hi), u = mul(face.du, 1 / g.Alen), v = mul(face.dv, 1 / g.slabB);
      const uv = pts.map((q) => { const e = add(q, mul(face.o, -1)); return [dot(e, u), dot(e, v)]; });
      const us = uv.map((x) => x[0]), vs = uv.map((x) => x[1]);
      const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
      const mu = us.reduce((a, b) => a + b, 0) / us.length, mv = vs.reduce((a, b) => a + b, 0) / vs.length;
      const poly = pts.map((q, i) => ({ q, a: Math.atan2(uv[i][1] - mv, uv[i][0] - mu) })).sort((a, b) => a.a - b.a).map((x) => x.q);
      const o = add(add(face.o, mul(u, u0)), mul(v, v0)), du = mul(u, u1 - u0), dv = mul(v, v1 - v0);
      if (u1 - u0 > 1 && v1 - v0 > 1) {
        const [w, h] = size(u1 - u0, v1 - v0, p.real ? 900 : 260);
        lay(tileOf(p, o, du, dv, w, h), o, du, dv, poly, 1);
        c.strokeStyle = acc; c.lineWidth = 2; path(poly); c.stroke();
      }
    }
  }
}
