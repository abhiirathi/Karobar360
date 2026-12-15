"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Camera, ImagePlus, Trash2 } from "lucide-react";
import { cornersUsed, FACES, FACE_LABEL, FULL_QUAD, quadOk, startCorners, wholeFaces, type Pic } from "@/lib/stone/blockphotos";
import type { BlockPhotos as Photos, FaceKey, PhotoPt } from "@/lib/stone/types";
import { fileSrc } from "./files";
import { Drawer, Note, Seg, readPhoto } from "./ui";

type Slot = "whole" | FaceKey;
type Draft = { src: string; pts: PhotoPt[]; end: "right" | "left"; top: boolean };
const FACE_HINT: Record<FaceKey, string> = {
  front: "Long side", top: "From above", right: "Short side", left: "Short side", back: "Other long side", bottom: "If you can reach it",
};

/**
 * Cut planner: the real photos of a block. One photo of the whole block gives up to three faces at once; a photo of
 * a face on its own is sharper and wins over it. The corners are marked by hand, so slanting photos work too.
 */
export default function BlockPhotos({ photos, pics, existing, saved, onChange, say }: {
  photos: Photos | undefined;
  /** The straightened faces in use, for the tiles. */
  pics: Partial<Record<FaceKey, Pic>>;
  /** Photos already on the block's record, to pick from. */
  existing: string[];
  /** Saved with the block; otherwise they stay on this screen only. */
  saved: boolean;
  onChange: (p: Photos) => void;
  say: (t: string, tone?: "neg" | "good") => void;
}) {
  const [slot, setSlot] = useState<Slot | null>(null);
  const any = !!photos?.whole || Object.keys(photos?.faces ?? {}).length > 0;
  return (
    <div className="rounded-2xl bg-surface p-3 sm:p-4">
      <div className="font-semibold">Real photos of this block</div>
      <p className="mt-0.5 max-w-[70ch] text-[0.86rem] text-ink-2">
        {any ? "The block and its slabs below are made from these photos. More faces make a better picture."
          : "Add a photo of the full block, photos of its surfaces, or both. The slabs below are then cut from your photos at any angle."}
      </p>
      <div className="scroll-thin -mx-1 mt-2 flex gap-x-2.5 gap-y-3 overflow-x-auto px-1 pb-1 pt-1 sm:flex-wrap sm:overflow-visible">
        <Tile wide label="Full block" hint="Shows 2 or 3 faces" on={!!photos?.whole} onClick={() => setSlot("whole")}>
          {photos?.whole && <img src={fileSrc(photos.whole.src)} alt="" className="h-full w-full object-cover" />}
        </Tile>
        {FACES.map((f) => {
          const own = !!photos?.faces?.[f];
          return <Tile key={f} label={FACE_LABEL[f]} hint={own ? "Own photo" : pics[f] ? "From full photo" : FACE_HINT[f]} on={!!pics[f]} onClick={() => setSlot(f)}>{pics[f] && <PicView pic={pics[f]!} />}</Tile>;
        })}
      </div>
      {any && !saved && <p className="mt-2 text-[0.8rem] text-ink-3">These photos stay on this screen only. Pick a block you can edit to save them with it.</p>}
      {slot && <Editor key={slot} slot={slot} photos={photos} existing={existing} say={say} onClose={() => setSlot(null)} onChange={(p) => { onChange(p); setSlot(null); }} />}
    </div>
  );
}

function Tile({ label, hint, on, wide, onClick, children }: { label: string; hint: string; on: boolean; wide?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`focusable group shrink-0 rounded-xl text-left ${wide ? "w-40" : "w-28"}`}>
      <span className={`grid h-20 place-items-center overflow-hidden rounded-xl transition-colors ${on ? "bg-surface-2 ring-2 ring-accent" : "border border-dashed border-ink/25 bg-ground text-ink-3 group-hover:bg-surface-2"}`}>
        {on ? children : <Camera size={18} />}
      </span>
      <span className="mt-1 block text-[0.82rem] font-medium">{label}</span>
      <span className="block text-[0.74rem] text-ink-3">{hint}</span>
    </button>
  );
}

function PicView({ pic }: { pic: Pic }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = pic.w; c.height = pic.h;
    c.getContext("2d")!.putImageData(new ImageData(Uint8ClampedArray.from(pic.data), pic.w, pic.h), 0, 0);
  }, [pic]);
  return <canvas ref={ref} className="h-full w-full object-cover" />;
}

function Editor({ slot, photos, existing, say, onClose, onChange }: { slot: Slot; photos: Photos | undefined; existing: string[]; say: (t: string, tone?: "neg" | "good") => void; onClose: () => void; onChange: (p: Photos) => void }) {
  const whole = slot === "whole";
  const now = slot === "whole" ? photos?.whole : photos?.faces?.[slot];
  const fresh = (src: string): Draft => ({ src, pts: whole ? startCorners("right") : FULL_QUAD.map(([x, y]) => [x, y]), end: "right", top: true });
  const [d, setD] = useState<Draft | null>(() => {
    if (slot === "whole") return photos?.whole ? { ...photos.whole } : null;
    const f = photos?.faces?.[slot];
    return f ? { src: f.src, pts: f.quad, end: "right", top: true } : null;
  });
  const [busy, setBusy] = useState(false);
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const take = async (l: FileList | null) => {
    const f = l?.[0];
    if (!f) return;
    setBusy(true);
    try { setD(fresh(await readPhoto(f, 1600))); } catch { say("Could not read that photo. Try another one.", "neg"); }
    setBusy(false);
  };

  const quads: { label: string; c: number[] }[] = !d ? [] : whole
    ? Object.entries(wholeFaces(d.end, d.top)).map(([f, c]) => ({ label: FACE_LABEL[f as FaceKey], c: c! }))
    : [{ label: FACE_LABEL[slot as FaceKey], c: [0, 1, 2, 3] }];
  const good = quads.every((q) => quadOk(q.c.map((i) => d!.pts[i])));
  const save = () => {
    if (!d || !good) return;
    if (slot === "whole") onChange({ ...photos, whole: { src: d.src, end: d.end, top: d.top, pts: d.pts } });
    else onChange({ ...photos, faces: { ...photos?.faces, [slot]: { src: d.src, quad: d.pts } } });
  };
  const remove = () => {
    if (slot === "whole") { const { whole: _, ...rest } = photos ?? {}; onChange(rest); }
    else { const faces = { ...photos?.faces }; delete faces[slot]; onChange({ ...photos, faces }); }
  };
  const inputs = (
    <>
      <input ref={cam} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Take photo" onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
      <input ref={pick} type="file" accept="image/*" className="sr-only" aria-label="Choose photo" onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
    </>
  );

  return (
    <Drawer open wide title={whole ? "Photo of the full block" : `Surface photo: ${FACE_LABEL[slot as FaceKey]}`} onClose={onClose}
      sub={whole ? "Stand at a corner so that the long side and one end show, and the top if you can." : "Stand straight in front of the surface and fit all of it in the photo."}
      footer={d
        ? <><button className="btn btn-primary" disabled={!good || busy} onClick={save}>Use this photo</button>
            <button className="btn btn-quiet" disabled={busy} onClick={() => pick.current?.click()}><ImagePlus size={15} />Change photo</button>
            {now && <button className="btn btn-quiet ml-auto" onClick={remove}><Trash2 size={15} />Remove</button>}{inputs}</>
        : <><button className="btn btn-primary" disabled={busy} onClick={() => cam.current?.click()}><Camera size={15} />Take photo</button>
            <button className="btn btn-quiet" disabled={busy} onClick={() => pick.current?.click()}><ImagePlus size={15} />Choose photo</button>{inputs}</>}>
      {!d ? (
        <div className="space-y-5">
          <button type="button" onClick={() => pick.current?.click()} className="focusable grid w-full place-items-center rounded-2xl border border-dashed border-ink/25 bg-surface px-4 py-14 text-center text-ink-2">
            <ImagePlus size={24} className="text-ink-3" />
            <span className="mt-2 text-[0.92rem]">{busy ? "Reading…" : "Take a photo now or choose one from this device"}</span>
          </button>
          {existing.length > 0 && (
            <div>
              <div className="text-[0.86rem] font-medium text-ink-2">Or use a photo already on this block</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {existing.map((p, i) => <button key={i} type="button" onClick={() => setD(fresh(p))} className="focusable h-20 w-28 overflow-hidden rounded-xl bg-surface-2"><img src={fileSrc(p)} alt={`Block photo ${i + 1}`} className="h-full w-full object-cover" /></button>)}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {whole && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.88rem]">
              <span className="flex items-center gap-2"><span className="text-ink-2">End you can see</span>
                <Seg tabs={[{ key: "left" as const, label: "Left end" }, { key: "right" as const, label: "Right end" }]} value={d.end} onChange={(end) => setD({ ...d, end, pts: startCorners(end) })} /></span>
              <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={d.top} onChange={(e) => setD({ ...d, top: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />The top can be seen</label>
            </div>
          )}
          <p className="text-[0.88rem] text-ink-2">{whole ? "Drag each dot onto that corner of the block." : "Drag the four dots onto the corners of the surface, so that nothing around it is counted."}</p>
          <Corners src={fileSrc(d.src)} pts={d.pts} used={whole ? cornersUsed(d.end, d.top) : [0, 1, 2, 3]} quads={quads} onMove={(i, p) => setD((x) => x && { ...x, pts: x.pts.map((q, j) => (j === i ? p : q)) })} />
          {!good && <Note tone="warn">The dots cross over each other. Put each one on its own corner so that every surface is a plain four-sided shape.</Note>}
        </div>
      )}
    </Drawer>
  );
}

/** The photo with a dot on every corner to drag (or move with the arrow keys), and a magnifier while dragging. */
function Corners({ src, pts, used, quads, onMove }: { src: string; pts: PhotoPt[]; used: number[]; quads: { label: string; c: number[] }[]; onMove: (i: number, p: PhotoPt) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<number | null>(null);
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const move = (e: PointerEvent, i: number) => {
    const r = box.current!.getBoundingClientRect();
    onMove(i, [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)]);
  };
  const key = (e: KeyboardEvent, i: number) => {
    const k = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
    if (!k) return;
    e.preventDefault();
    onMove(i, [clamp(pts[i][0] + k[0] * 0.004), clamp(pts[i][1] + k[1] * 0.004)]);
  };
  const Z = 3, R = 116; // magnifier: times, px
  const w = box.current?.clientWidth ?? 0, h = box.current?.clientHeight ?? 0;
  return (
    <div className="grid place-items-center rounded-2xl bg-surface-2 p-5">
      <div ref={box} className="relative inline-block select-none">
        <img src={src} alt="" draggable={false} className="block max-h-[56vh] max-w-full rounded-md" />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
          {quads.map((q) => <polygon key={q.label} points={q.c.map((i) => `${pts[i][0] * 100},${pts[i][1] * 100}`).join(" ")} fill="var(--accent)" fillOpacity={0.14} stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
        </svg>
        {quads.map((q) => (
          <span key={q.label} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-black/60 px-2 py-0.5 text-[0.74rem] text-white" style={{ left: `${(q.c.reduce((a, i) => a + pts[i][0], 0) / 4) * 100}%`, top: `${(q.c.reduce((a, i) => a + pts[i][1], 0) / 4) * 100}%` }}>{q.label}</span>
        ))}
        {used.map((i) => (
          <button key={i} type="button" aria-label={`Corner ${used.indexOf(i) + 1}`} onKeyDown={(e) => key(e, i)}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setHeld(i); }}
            onPointerMove={(e) => { if (held === i) move(e, i); }} onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)}
            className="focusable absolute grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none place-items-center rounded-full active:cursor-grabbing" style={{ left: `${pts[i][0] * 100}%`, top: `${pts[i][1] * 100}%` }}>
            <span className="h-4 w-4 rounded-full border-2 border-white bg-accent shadow-[0_0_0_1px_rgba(0,0,0,0.45)]" />
          </button>
        ))}
        {held !== null && w > 0 && (
          <div aria-hidden className="pointer-events-none absolute top-1 overflow-hidden rounded-full border-2 border-white bg-black shadow-lg" style={{ width: R, height: R, ...(pts[held][0] < 0.5 ? { right: 4 } : { left: 4 }) }}>
            <img src={src} alt="" className="absolute max-w-none" style={{ width: w * Z, height: h * Z, left: R / 2 - 2 - pts[held][0] * w * Z, top: R / 2 - 2 - pts[held][1] * h * Z }} />
            <span className="absolute left-1/2 top-0 h-full w-px bg-white/80" /><span className="absolute left-0 top-1/2 h-px w-full bg-white/80" />
          </div>
        )}
      </div>
    </div>
  );
}
