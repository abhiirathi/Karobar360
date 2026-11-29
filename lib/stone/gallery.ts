// Inventory gallery: photos of blocks, lots and slabs, and matching a photo to its record by number,
// so the team can photograph stock on a phone or PC and the photo lands on the right block, lot or slab.
import type { Block, Slab, SlabLot, StoneDB } from "./types";

export type GKind = "block" | "lot" | "slab";
export type GRef = { kind: GKind; id: string; lotId?: string; no: string };
export const MAX_PHOTOS = 12;

/** Numbers compared without case, spaces or separators: "mw 228/03", "MW-228_03" and "MW-228-03" are the same. */
export const normNo = (s: string) => s.toUpperCase().replace(/\s+/g, "").replace(/[/\\_.]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");

export type Index = { find: (no: string) => GRef | null; all: GRef[] };

/** Every block, lot and slab number in view, for matching. A slab number wins over a lot, a lot over a block. */
export function indexOf(db: StoneDB): Index {
  const slabs = new Map<string, GRef>(), lots = new Map<string, GRef>(), blocks = new Map<string, GRef>();
  for (const b of db.blocks) blocks.set(normNo(b.no), { kind: "block", id: b.id, no: b.no });
  for (const l of db.lots) {
    lots.set(normNo(l.lotNo), { kind: "lot", id: l.id, no: l.lotNo });
    for (const x of l.slabs ?? []) slabs.set(normNo(x.no), { kind: "slab", id: x.id, lotId: l.id, no: x.no });
  }
  const exact = (n: string) => slabs.get(n) ?? lots.get(n) ?? blocks.get(n) ?? null;
  return {
    find: (raw: string) => {
      const n = normNo(raw);
      if (!n) return null;
      return exact(n) ?? exact(n.replace(/^(BLOCK|LOT|SLAB)-?/, "")) ?? null;
    },
    all: [...blocks.values(), ...lots.values(), ...slabs.values()],
  };
}

/**
 * The record a photo file belongs to, from its name: "MW-228.jpg", "L-120.jpeg", "MW-228_03.jpg" (slab MW-228/03),
 * "Lot L-120 (2).jpg" or "MW-228-2.jpg" for a second photo of the same block.
 */
export function matchFile(ix: Index, fileName: string): GRef | null {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, "").trim();
  const direct = ix.find(base);
  if (direct) return direct;
  // A copy number at the end: " (2)", "-2", "_2", " 2", "-b".
  const stripped = base.replace(/\s*\(\d+\)$/, "").replace(/[\s_-](\d{1,2}|[a-z])$/i, "");
  return stripped !== base ? ix.find(stripped) : null;
}

export const kindLabel = (k: GKind) => (k === "block" ? "Block" : k === "lot" ? "Lot" : "Slab");

/** The photos a record has now. */
export function photosOf(db: StoneDB, r: GRef): string[] {
  if (r.kind === "block") return db.blocks.find((b) => b.id === r.id)?.photos ?? [];
  const lot = db.lots.find((l) => l.id === (r.kind === "lot" ? r.id : r.lotId));
  if (r.kind === "lot") return lot?.photos ?? [];
  return lot?.slabs?.find((x) => x.id === r.id)?.photos ?? [];
}

/** Adds photos to records in place (inside an update), keeping each record under MAX_PHOTOS. Returns how many were added. */
export function addPhotos(d: StoneDB, items: { ref: GRef; url: string }[]) {
  let n = 0;
  for (const { ref, url } of items) {
    let host: { photos?: string[] } | undefined;
    if (ref.kind === "block") host = d.blocks.find((b: Block) => b.id === ref.id);
    else {
      const lot = d.lots.find((l: SlabLot) => l.id === (ref.kind === "lot" ? ref.id : ref.lotId));
      host = ref.kind === "lot" ? lot : lot?.slabs?.find((x: Slab) => x.id === ref.id);
    }
    if (!host) continue;
    const list = host.photos ?? [];
    if (list.length >= MAX_PHOTOS) continue;
    host.photos = [...list, url];
    n++;
  }
  return n;
}

/** Removes one photo from a record (inside an update). */
export function removePhoto(d: StoneDB, ref: GRef, i: number) {
  const host = ref.kind === "block" ? d.blocks.find((b) => b.id === ref.id)
    : ref.kind === "lot" ? d.lots.find((l) => l.id === ref.id)
    : d.lots.find((l) => l.id === ref.lotId)?.slabs?.find((x) => x.id === ref.id);
  if (host?.photos) host.photos = host.photos.filter((_, j) => j !== i);
}
