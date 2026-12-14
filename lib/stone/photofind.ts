// Find by photo, the stock side: which lots and blocks can be found by photo, and with which photos.
// A lot is found by its own photos, its slabs' photos, and (weaker evidence) the photos of the block it was cut from.
import { IN_STOCK } from "./godowns";
import type { Block, SlabLot, StoneDB } from "./types";

export type FindItem = { kind: "lot"; lot: SlabLot; block?: Block } | { kind: "block"; block: Block };

/** Weight of each kind of photo: a slab or lot photo shows the polished face; a block photo shows rough stone. */
export const PHOTO_WEIGHT = { lot: 1, slab: 1, block: 0.88 };

export interface StockEntry { item: FindItem; photos: { src: string; weight: number }[] }

/**
 * Stock that can be matched: lots with slabs left (all lots when `sold` is on) and blocks still held as blocks.
 * Photos are deduplicated; entries without any photo are left out and counted separately.
 */
export function stockForPhotos(db: StoneDB, sold = false): { entries: StockEntry[]; withPhotos: number; total: number } {
  const blocks = new Map(db.blocks.map((b) => [b.id, b]));
  const entries: StockEntry[] = [];
  let total = 0;
  for (const lot of db.lots) {
    if (!sold && !(lot.available > 0)) continue;
    total++;
    const block = blocks.get(lot.blockId);
    const seen = new Set<string>();
    const photos: { src: string; weight: number }[] = [];
    const add = (src: string | undefined, weight: number) => { if (src && !seen.has(src)) { seen.add(src); photos.push({ src, weight }); } };
    for (const p of lot.photos ?? []) add(p, PHOTO_WEIGHT.lot);
    for (const s of lot.slabs ?? []) if (sold || s.status === "stock") for (const p of s.photos ?? []) add(p, PHOTO_WEIGHT.slab);
    for (const p of block?.photos ?? []) add(p, PHOTO_WEIGHT.block);
    if (photos.length) entries.push({ item: { kind: "lot", lot, block }, photos });
  }
  for (const b of db.blocks) {
    if (!IN_STOCK.includes(b.status) && !(sold && b.status === "processing")) continue;
    total++;
    const photos = [...new Set(b.photos ?? [])].map((src) => ({ src, weight: PHOTO_WEIGHT.block }));
    if (photos.length) entries.push({ item: { kind: "block", block: b }, photos });
  }
  return { entries, withPhotos: entries.length, total };
}

/** A short key for a photo, for the fingerprint cache (data URLs are long). */
export function photoKey(src: string): string {
  if (src.startsWith("file:")) return src;
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < src.length; i += 1 + (src.length > 20000 ? 3 : 0)) {
    const c = src.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519);
  }
  return `d:${src.length}:${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}
