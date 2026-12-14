"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Palette } from "lucide-react";
import { n0, n2 } from "@/lib/stone/calc";
import { AXIS_LABEL, COMPARE_ANGLES, cut, DEFAULT_CUT, keptAxis, slabOffset, type Axis, type CutInput } from "@/lib/stone/cutplan";
import { BEDDING_LABEL, defaultTex, fromHex, paintPlane, paletteOf, PATTERN_LABEL, seedOf, toHex, type Bedding, type Pattern, type TexParams } from "@/lib/stone/stonetex";
import type { Block, StoneType } from "@/lib/stone/types";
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

  const canvas = useRef<HTMLCanvasElement>(null);
  const geo = useMemo(() => geometry({ ...input, tiltWith: tilt }), [JSON.stringify(input), tilt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const id = setTimeout(() => {
      if (view === "block") drawBlock(cv, geo, tex, slabN, r.slabs);
      else drawSlab(cv, geo, tex, slabN, view === "book" ? book : 1);
    }, 30);
    return () => clearTimeout(id);
  }, [view, JSON.stringify(input), JSON.stringify(tex), slabN, book, geo, r.slabs]); // eslint-disable-line react-hooks/exhaustive-deps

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
    g.fillText(`${name} · ${input.angle}° cut · ${n2(r.slabA)} × ${n2(r.slabB)} cm · Simulated preview, not a photo`, 10, cv.height + 22);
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
          <F label="Block">
            <Sel value={src} onChange={setSrc} options={opts} placeholder="Type a size instead" />
          </F>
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
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Full slabs" value={n0(r.slabs)} sub={r.tapered ? `+ ${r.tapered} tapered off-cut pieces` : "No tapered pieces"} />
            <Stat label="Slab size" value={pair(r.slabA, r.slabB, u)} sub={`${n2(r.slabSqft)} sq ft each`} />
            <Stat label="Total sq ft" value={n0(r.sqft)} sub={`${n2(r.sqm)} m² of slabs`} />
            <Stat label="Stone used" value={`${n0(r.usedPct)}%`} sub={`Blade ${n0(r.kerfPct)}% · waste ${n0(r.wastePct)}%`} tone={r.wastePct > 35 ? "warn" : undefined} />
          </div>
          {!r.ok && <Note tone="warn">At this angle the block is too short along the {AXIS_LABEL[c.across]} for even one full slab. Try a squarer cut or cut across another side.</Note>}

          <div className="rounded-2xl bg-surface p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Seg tabs={[{ key: "block" as View, label: "Block" }, { key: "slab" as View, label: "Slab face" }, { key: "book" as View, label: "Book-match" }]} value={view} onChange={setView} />
              {view === "book" && <Seg tabs={[{ key: "2", label: "2 slabs" }, { key: "4", label: "4 slabs" }]} value={String(book)} onChange={(k) => setBook(k === "4" ? 4 : 2)} />}
              <div className="ml-auto flex gap-2">
                <button className="btn btn-quiet btn-sm" onClick={() => setLook((x) => !x)} aria-expanded={look}><Palette size={15} />Look</button>
                <button className="btn btn-quiet btn-sm" onClick={download}><Download size={15} />Download image</button>
              </div>
            </div>
            {look && (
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
              <canvas ref={canvas} className="h-auto max-w-full" />
            </div>
            {view !== "block" && r.slabs > 1 && (
              <F label={`Slab ${slabN + 1} of ${r.slabs}`}>
                <input type="range" min={0} max={r.slabs - 1} value={slabN} onChange={(e) => setSlabNo(Number(e.target.value))} className="w-full" />
              </F>
            )}
            {view === "block" && r.slabs > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[0.8rem] text-ink-3">
                <span>Lines on the block show where the saw cuts{r.slabs > 30 ? " (every few cuts drawn)" : ""}.</span>
                <label className="flex items-center gap-2">Highlight slab <input type="range" min={0} max={Math.max(0, r.slabs - 1)} value={slabN} onChange={(e) => setSlabNo(Number(e.target.value))} /> <span className="num">{slabN + 1}</span></label>
              </div>
            )}
            <p className="mt-3 text-[0.8rem] text-ink-3">
              Simulated preview from the stone type, colours and vein direction. Nobody can see inside a block, so real slabs will differ;
              slab count, size and waste are exact for the size entered.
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

function drawSlab(cv: HTMLCanvasElement, g: Geo, tex: TexParams, n: number, copies: 1 | 2 | 4) {
  const maxW = copies === 1 ? 640 : 760, maxH = 420;
  const aspect = g.Alen / g.slabB;
  const cols = copies === 1 ? 1 : 2, rows = copies === 4 ? 2 : 1;
  let w = maxW / cols, h = w / aspect;
  if (h * rows > maxH) { h = maxH / rows; w = h * aspect; }
  w = Math.max(40, Math.round(w)); h = Math.max(40, Math.round(h));
  // Painted at a lower resolution, then scaled up: the look is the same and it stays quick.
  const k = Math.min(1, 300 / Math.max(w, h));
  const pw = Math.max(20, Math.round(w * k)), ph = Math.max(20, Math.round(h * k));
  const o = slabOrigin(g, n);
  const top = add(o, mul(g.d, g.slabB));
  const buf = paintPlane(tex, top, mul(g.eA, g.Alen), mul(g.d, -g.slabB), pw, ph);
  const tile = document.createElement("canvas");
  tile.width = pw; tile.height = ph;
  tile.getContext("2d")!.putImageData(new ImageData(Uint8ClampedArray.from(buf), pw, ph), 0, 0);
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

function drawBlock(cv: HTMLCanvasElement, g: Geo, tex: TexParams, hi: number, slabs: number) {
  const { L, W, H } = g;
  const c30 = Math.cos(Math.PI / 6), s30 = 0.5;
  const s = Math.min(560 / ((L + W) * c30), 380 / ((L + W) * s30 + H));
  const cw = Math.round((L + W) * c30 * s + 24), ch = Math.round(((L + W) * s30 + H) * s + 24);
  const P = (x: number, y: number, z: number): [number, number] => [12 + W * c30 * s + (x - y) * c30 * s, 12 + H * s + (x + y) * s30 * s - z * s];
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
  cv.style.width = `${cw}px`;
  const c = cv.getContext("2d")!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, cw, ch);
  // Three faces the eye sees: the top (z = H), the front (y = W) and the right end (x = L).
  const faces: { o: V3; du: V3; dv: V3; ul: number; vl: number; shade: number }[] = [
    { o: [0, 0, H], du: [L, 0, 0], dv: [0, W, 0], ul: L, vl: W, shade: 1 },
    { o: [0, W, H], du: [L, 0, 0], dv: [0, 0, -H], ul: L, vl: H, shade: 0.9 },
    { o: [L, W, H], du: [0, -W, 0], dv: [0, 0, -H], ul: W, vl: H, shade: 0.8 },
  ];
  for (const f of faces) {
    const k = 150 / Math.max(f.ul, f.vl);
    const pw = Math.max(8, Math.round(f.ul * k)), ph = Math.max(8, Math.round(f.vl * k));
    const buf = paintPlane(tex, f.o, f.du, f.dv, pw, ph);
    for (let i = 0; i < buf.length; i += 4) { buf[i] *= f.shade; buf[i + 1] *= f.shade; buf[i + 2] *= f.shade; }
    const t = document.createElement("canvas");
    t.width = pw; t.height = ph;
    t.getContext("2d")!.putImageData(new ImageData(Uint8ClampedArray.from(buf), pw, ph), 0, 0);
    const [ox, oy] = P(...f.o);
    const [ux, uy] = P(f.o[0] + f.du[0], f.o[1] + f.du[1], f.o[2] + f.du[2]);
    const [vx, vy] = P(f.o[0] + f.dv[0], f.o[1] + f.dv[1], f.o[2] + f.dv[2]);
    c.save();
    c.setTransform(dpr * (ux - ox) / pw, dpr * (uy - oy) / pw, dpr * (vx - ox) / ph, dpr * (vy - oy) / ph, dpr * ox, dpr * oy);
    c.drawImage(t, 0, 0);
    c.restore();
  }
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Saw cuts: where each cutting plane meets the three visible faces.
  if (slabs > 0) {
    const every = Math.max(1, Math.ceil(slabs / 30));
    const plane = (n: number) => { const o = slabOrigin(g, n); return dot(o, g.nrm); };
    const segs = (cval: number) => {
      const out: [number, number][][] = [];
      for (const f of faces) {
        const corners: V3[] = [f.o, add(f.o, f.du), add(add(f.o, f.du), f.dv), add(f.o, f.dv)];
        const pts: V3[] = [];
        for (let i = 0; i < 4; i++) {
          const a = corners[i], b = corners[(i + 1) % 4];
          const fa = dot(a, g.nrm) - cval, fb = dot(b, g.nrm) - cval;
          if ((fa <= 0 && fb > 0) || (fa > 0 && fb <= 0)) { const t = fa / (fa - fb); pts.push(add(a, mul(add(b, mul(a, -1)), t))); }
        }
        if (pts.length >= 2) out.push(pts.slice(0, 2).map((p) => P(...p)));
      }
      return out;
    };
    const stroke = (n: number, color: string, wdt: number) => {
      c.strokeStyle = color; c.lineWidth = wdt;
      for (const sg of segs(plane(n))) { c.beginPath(); c.moveTo(sg[0][0], sg[0][1]); c.lineTo(sg[1][0], sg[1][1]); c.stroke(); }
    };
    for (let n = 0; n < slabs; n += every) stroke(n, "rgba(20,20,20,0.35)", 0.8);
    const acc = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#b45309";
    stroke(Math.min(hi, slabs - 1), acc, 2.2);
  }
  // Block outline
  c.strokeStyle = "rgba(0,0,0,0.55)"; c.lineWidth = 1;
  const edge = (a: V3, b: V3) => { const [x1, y1] = P(...a), [x2, y2] = P(...b); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  edge([0, 0, H], [L, 0, H]); edge([L, 0, H], [L, W, H]); edge([L, W, H], [0, W, H]); edge([0, W, H], [0, 0, H]);
  edge([0, W, H], [0, W, 0]); edge([0, W, 0], [L, W, 0]); edge([L, W, 0], [L, 0, 0]); edge([L, 0, 0], [L, 0, H]); edge([L, W, 0], [L, W, H]);
}
