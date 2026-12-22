// What goes in the PDF catalogue for buyers: every slab lot free to sell and every block in stock, as one list.
// Blocks are not marked as blocks; their quantity is the sq ft they should give, kept on the low side.
import { inStock } from "./godowns";
import { DEFAULT_KERF, maxSqftOf } from "./machines";
import { freeSqft } from "./reserve";
import type { Block, SlabLot, StoneDB } from "./types";

/** The least taken off a block's worked-out sq ft before it is offered to a buyer. */
export const MIN_CUTOFF = 15;

export interface CatOptions {
  thicknessMm: number; // thickness and polish offered for stock that is not cut yet
  finish: string;
  cutoff: number; // % taken off a block's estimate, never below MIN_CUTOFF
}
export interface CatItem {
  key: string;
  blockNo: string; // empty when the lot has no block of ours (bought or imported slabs)
  lotNo: string; // empty for a block
  quality: string;
  finish: string;
  thicknessMm: number;
  sqft: number; // free to sell; whole sq ft
  photos: string[];
}
export interface CatStock {
  items: CatItem[];
  noSize: string[]; // blocks left out because their size is not entered
}

/** Sq ft to offer from an uncut block: the full slabs it can give, blade width counted, less the cut-off, rounded down to 10. */
export function offerSqft(b: Pick<Block, "l" | "w" | "h">, o: CatOptions): number {
  const cut = Math.min(90, Math.max(MIN_CUTOFF, o.cutoff || 0));
  return Math.floor((maxSqftOf(b.l, b.w, b.h, o.thicknessMm, DEFAULT_KERF) * (100 - cut)) / 1000 + 1e-9) * 10;
}

/** `root` is the whole company, to find a lot's block when the block belongs to another firm of the group. */
export function catalogueStock(db: StoneDB, root: StoneDB, o: CatOptions): CatStock {
  const block = new Map(root.blocks.map((b) => [b.id, b]));
  const items: CatItem[] = [], noSize: string[] = [];
  const lotPhotos = (l: SlabLot, b?: Block) => {
    const own = [...(l.photos ?? []), ...(l.slabs ?? []).filter((s) => s.status === "stock").flatMap((s) => s.photos ?? [])];
    return [...new Set(own.length ? own : b?.photos ?? [])];
  };
  for (const l of db.lots) {
    const sqft = Math.floor(freeSqft(l));
    if (sqft <= 0) continue;
    const b = block.get(l.blockId);
    items.push({ key: `lot:${l.id}`, blockNo: b?.no ?? "", lotNo: l.lotNo, quality: l.variety, finish: l.finish, thicknessMm: l.thicknessMm, sqft, photos: lotPhotos(l, b) });
  }
  for (const b of db.blocks) {
    if (!inStock(b)) continue;
    const sqft = offerSqft(b, o);
    if (sqft <= 0) { noSize.push(b.no); continue; }
    items.push({ key: `block:${b.id}`, blockNo: b.no, lotNo: "", quality: b.variety, finish: o.finish, thicknessMm: o.thicknessMm, sqft, photos: [...new Set(b.photos ?? [])] });
  }
  // Slabs ready to sell come first, then the blocks; each by quality and number.
  const uncut = (i: CatItem) => (i.key.startsWith("block:") ? 1 : 0);
  items.sort((a, b) => uncut(a) - uncut(b) || a.quality.localeCompare(b.quality) || (a.blockNo || a.lotNo).localeCompare(b.blockNo || b.lotNo, undefined, { numeric: true }));
  return { items, noSize };
}
