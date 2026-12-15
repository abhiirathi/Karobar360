// Slabs added straight into stock, without a block: a depot's opening stock, or slabs it got ready-made.
// Prices are optional; the weight is worked out from size × thickness unless someone weighed the lot.

import { r2, slabTonnes, today, uid } from "./calc";
import { cleanAliases } from "./aliases";
import { slabArea, slabNo, syncLot } from "./slabs";
import type { Grade, Slab, SlabLot, StoneType } from "./types";

/** Slabs of one size in the lot, in cm. A lot can hold several sizes. */
export type SizeRow = { slabs: number; l: number; w: number };

export type DirectLot = {
  lotNo: string; date: string; firmId: string;
  variety: string; aliases?: string[]; stoneType: StoneType; thicknessMm: number; finish: string; grade: Grade;
  sizes: SizeRow[];
  sqft: number; // typed total, 0 = from the sizes
  tonnes: number; // typed weight, 0 = worked out
  costRate: number; // ₹/sq ft, 0 = not known yet
  listRate: number; // ₹/sq ft, 0 = not set
  location: string; note: string;
};

export const blankDirect = (lotNo: string, firmId = ""): DirectLot => ({
  lotNo, date: today(), firmId, variety: "", aliases: undefined, stoneType: "marble", thicknessMm: 18, finish: "Polished", grade: "A",
  sizes: [{ slabs: 0, l: 0, w: 0 }], sqft: 0, tonnes: 0, costRate: 0, listRate: 0, location: "", note: "",
});

export const directSlabs = (f: Pick<DirectLot, "sizes">) => f.sizes.reduce((a, s) => a + s.slabs, 0);
/** Sq ft from the sizes typed. 0 while any row with slabs has no size: then the total must be typed. */
export const sizedSqft = (f: Pick<DirectLot, "sizes">) => (f.sizes.some((s) => s.slabs > 0 && !(s.l > 0 && s.w > 0)) ? 0 : r2(f.sizes.reduce((a, s) => a + slabArea(s.l, s.w) * s.slabs, 0)));
export const directSqft = (f: Pick<DirectLot, "sizes" | "sqft">) => f.sqft || sizedSqft(f);

/** What still has to be filled in, or "". Prices, weight and rack are never asked for. */
export function directMissing(f: DirectLot, taken: string[]): string {
  const no = f.lotNo.trim().toUpperCase();
  if (!no) return "Enter a lot no.";
  if (taken.some((x) => x.trim().toUpperCase() === no)) return "This lot no. is already used";
  if (!f.variety.trim()) return "Enter the quality";
  if (!(f.thicknessMm > 0)) return "Enter the thickness";
  if (!(directSlabs(f) > 0)) return "Enter the number of slabs";
  if (!(directSqft(f) > 0)) return "Enter the slab size or the total sq ft";
  return "";
}

/** The stock lot, with one record per slab. A typed total is spread over the slabs in proportion to their size. */
export function makeDirectLot(f: DirectLot, photos: string[] = []): SlabLot {
  const lotNo = f.lotNo.trim().toUpperCase();
  const total = directSqft(f);
  const bySize = sizedSqft(f);
  const n = directSlabs(f);
  const slabs: Slab[] = [];
  for (const s of f.sizes) for (let i = 0; i < s.slabs; i++) {
    slabs.push({ id: uid(), no: slabNo(lotNo, slabs.length + 1), blockId: "", l: s.l, w: s.w, sqft: r2(bySize ? (slabArea(s.l, s.w) * total) / bySize : total / n), grade: f.grade, status: "stock" });
  }
  // Rounding stays on the last slab, so the lot is exactly the total.
  const last = slabs[slabs.length - 1];
  last.sqft = r2(last.sqft + total - slabs.reduce((a, s) => a + s.sqft, 0));
  const lot: SlabLot = {
    id: uid(), lotNo, blockId: "", shipmentId: "", variety: f.variety.trim(), aliases: cleanAliases(f.aliases, f.variety), stoneType: f.stoneType, thicknessMm: f.thicknessMm, finish: f.finish, grade: f.grade,
    pieces: 0, sqft: 0, available: 0, cost: Math.round(f.costRate * total), listRate: f.listRate, site: "depot", location: f.location.trim(), createdAt: f.date || today(), source: "own", photos, slabs,
    ...(f.tonnes > 0 ? { kgSqft: (f.tonnes * 1000) / total } : {}), ...(f.note.trim() ? { note: f.note.trim() } : {}), ...(f.firmId ? { firmId: f.firmId } : {}),
  };
  syncLot(lot);
  return lot;
}

/** Stock with no block, bill or container behind it: its cost is whatever someone types, and may not be known. */
export const isDirect = (l: SlabLot) => !l.blockId && !l.shipmentId && l.source !== "purchase" && l.source !== "import";

/** Weight in tonnes of so many sq ft of a lot: as weighed when the lot has a weight, else size × thickness × density. */
export const lotTonnes = (l: Pick<SlabLot, "kgSqft" | "thicknessMm">, sqft: number, density: number) => (l.kgSqft ? Math.round(l.kgSqft * sqft) / 1000 : slabTonnes(sqft, l.thicknessMm, density));
