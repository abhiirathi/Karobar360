// Cut planner: how many slabs a block gives, how big they are and how much is lost, when it is cut
// square (90°) or at an angle. The geometry is exact; the slab face picture (lib/stone/stonetex.ts) is an estimate.
// Sizes are in cm, slab thickness and blade kerf in mm.

import { SQFT_PER_SQM } from "./calc";

/** The side of the block the slabs are stacked along (the saw moves across it, slab after slab). */
export type Axis = "l" | "w" | "h";

export interface CutInput {
  l: number; // block length, cm
  w: number;
  h: number;
  across: Axis; // slabs stacked along this side; a gang saw usually cuts across the width
  tiltWith: Axis; // the other side the cut leans towards when it is not square; usually the height
  angle: number; // between the cut and the side the slabs are stacked along: 90 = square cut
  thicknessMm: number;
  kerfMm: number; // width of the cut the blade takes
  trimCm: number; // dressing taken off every face before cutting
}

export interface CutResult {
  ok: boolean;
  slabs: number; // full slabs
  slabA: number; // slab length, cm (the side that is not leaning)
  slabB: number; // slab height, cm (grows when the cut leans)
  slabSqft: number; // one slab
  sqft: number; // all full slabs
  sqm: number;
  pitch: number; // cm along the stack per slab, kerf included
  wedge: number; // cm along the stack lost to the leaning cut, at the two ends together
  tapered: number; // part slabs cut through those wedges (off-cuts, tiles at best)
  usedPct: number; // stone that ends up in full slabs, of the whole block
  kerfPct: number; // stone turned to dust by the blade
  wastePct: number; // the rest: wedges, end pieces, dressing
}

const AXES: Axis[] = ["l", "w", "h"];
export const AXIS_LABEL: Record<Axis, string> = { l: "length", w: "width", h: "height" };

/** The side that is neither `across` nor `tiltWith`: it keeps its size on the slab. */
export const keptAxis = (across: Axis, tiltWith: Axis): Axis => AXES.find((a) => a !== across && a !== tiltWith) ?? "l";

/** The usual way: a gang saw cuts across the width, slabs as long and as high as the block. */
export const DEFAULT_CUT: Omit<CutInput, "l" | "w" | "h"> = { across: "w", tiltWith: "h", angle: 90, thicknessMm: 20, kerfMm: 5, trimCm: 0 };

export function cut(i: CutInput): CutResult {
  const dims = { l: i.l - 2 * i.trimCm, w: i.w - 2 * i.trimCm, h: i.h - 2 * i.trimCm };
  const tilt = i.tiltWith === i.across ? (i.across === "h" ? "w" : "h") : i.tiltWith;
  const S = dims[i.across], B = dims[tilt], A = dims[keptAxis(i.across, tilt)];
  const ang = Math.min(90, Math.max(5, i.angle || 90)) * Math.PI / 180;
  const sin = Math.sin(ang), cot = Math.abs(90 - i.angle) < 1e-9 ? 0 : Math.cos(ang) / sin;
  const t = i.thicknessMm / 10, k = i.kerfMm / 10;
  const empty: CutResult = { ok: false, slabs: 0, slabA: 0, slabB: 0, slabSqft: 0, sqft: 0, sqm: 0, pitch: 0, wedge: 0, tapered: 0, usedPct: 0, kerfPct: 0, wastePct: 100 };
  if (!(S > 0 && B > 0 && A > 0 && t > 0)) return empty;
  const pitch = (t + k) / sin; // along the stack, one slab and one cut
  const wedge = B * cot; // a leaning cut runs this far along the stack from bottom to top
  // A full slab needs its back face, its own thickness and the lean all inside the stack length.
  const room = S - wedge - t / sin;
  const slabs = room >= -1e-9 ? Math.floor(room / pitch + 1e-9) + 1 : 0;
  const slabB = B / sin;
  const slabSqm = (A * slabB) / 1e4;
  const sqm = slabs * slabSqm;
  const blockVol = i.l * i.w * i.h; // before dressing, so dressing counts as waste
  const used = slabs * A * slabB * t; // a leaning slab is A × B/sin × t of stone
  const kerfVol = Math.max(0, slabs - 1) * A * slabB * k;
  const tapered = wedge > 0 ? 2 * Math.ceil(wedge / pitch) : 0;
  const usedPct = Math.min(100, (used / blockVol) * 100);
  const kerfPct = Math.min(100 - usedPct, (kerfVol / blockVol) * 100);
  return {
    ok: slabs > 0,
    slabs, slabA: A, slabB, slabSqft: slabSqm * SQFT_PER_SQM, sqft: sqm * SQFT_PER_SQM, sqm,
    pitch, wedge, tapered, usedPct, kerfPct, wastePct: Math.max(0, 100 - usedPct - kerfPct),
  };
}

/** The same block at the usual angles, for comparing. */
export const COMPARE_ANGLES = [90, 75, 60, 45];

/**
 * Where slab number `n` (0 = first) sits: the stack offset of its face at the bottom of the block, in cm from the
 * dressed block's start. Its face leans `angle` degrees.
 */
export function slabOffset(i: CutInput, n: number): number {
  const ang = Math.min(90, Math.max(5, i.angle || 90)) * Math.PI / 180;
  return i.trimCm + n * ((i.thicknessMm + i.kerfMm) / 10) / Math.sin(ang);
}
