// Physical stock count and stock adjustments for slab lots.
// A count lists every lot in stock with what the tool expects. People in the yard tick each lot (or each slab) as present,
// or enter what they actually found. Closing the count corrects the lots that differ, each with a reason and who counted.

import { r2, today, uid } from "./calc";
import { slabCount, syncLot } from "./slabs";
import type { CountLine, Slab, SlabLot, StockAdjust, StockCount, StoneDB } from "./types";

export const countsOf = (db: StoneDB): StockCount[] => db.counts ?? [];
export const tracksSlabs = (l: SlabLot) => !!l.slabs?.length;
export const REASONS = ["Not entered when cut", "Not entered when bought", "Broken, not recorded", "Sent out without a bill", "Moved to another lot / rack", "Counted wrong earlier", "Theft or loss", "Other"];

/** Slabs a lot should have in the yard: in stock, plus reserved (still physically there). */
export const expectedSlabs = (l: SlabLot) => slabCount(l);

export function newCount(db: StoneDB, by: string, site: StockCount["site"]): StockCount {
  const lots = db.lots.filter((l) => l.available > 0 && (site === "all" || l.site === site));
  const n = countsOf(db).length + 1;
  return {
    id: uid(), no: `SC-${String(n).padStart(3, "0")}`, date: today(), by, site, added: [], note: "",
    lines: lots.sort((a, b) => (a.location || "").localeCompare(b.location || "") || a.lotNo.localeCompare(b.lotNo, "en", { numeric: true }))
      .map((l) => ({ lotId: l.id, expSlabs: expectedSlabs(l), expSqft: r2(l.available), state: "pending" as const, ...(tracksSlabs(l) ? { seen: [] } : {}) })),
  };
}

/** How far a line is from what the tool expects: + found more, − short. In slabs (or sq ft for lots without a slab count). */
export function lineDiff(l: CountLine, lot?: SlabLot) {
  if (l.state !== "diff") return 0;
  if (lot && tracksSlabs(lot) && l.seen) return (l.found ?? l.seen.length) - l.expSlabs;
  return (l.found ?? 0) - (lot && !lot.pieces ? l.expSqft : l.expSlabs);
}

/**
 * Corrects one lot's stock and records why.
 * Lots with single slabs: missing slabs are marked "missing", extra slabs are added at the lot's average size.
 * Lots counted in pieces: pieces and sq ft move by the average slab.
 */
export function adjustLot(lot: SlabLot, delta: number, e: { date: string; reason: string; by: string; countId?: string; missingIds?: string[] }) {
  const avg = lot.pieces ? lot.available / Math.max(1, slabCount(lot)) || lot.sqft / lot.pieces : 0;
  const entry: StockAdjust = { id: uid(), date: e.date, slabs: 0, sqft: 0, reason: e.reason, by: e.by, ...(e.countId ? { countId: e.countId } : {}) };
  if (tracksSlabs(lot)) {
    const before = lot.available;
    if (delta < 0) {
      const inStock = lot.slabs!.filter((s) => s.status === "stock");
      const gone = e.missingIds?.length ? inStock.filter((s) => e.missingIds!.includes(s.id)) : inStock.slice(delta);
      for (const s of gone) { s.status = "missing"; s.note = [s.note, `Missing on count ${e.date}`].filter(Boolean).join(" · "); }
      entry.slabIds = gone.map((s) => s.id);
      entry.slabs = -gone.length;
    } else if (delta > 0) {
      const base = lot.slabs![lot.slabs!.length - 1];
      const prefix = base?.no.includes("/") ? base.no.slice(0, base.no.lastIndexOf("/")) : lot.lotNo;
      const start = lot.slabs!.length;
      const add: Slab[] = Array.from({ length: delta }, (_, i) => ({ id: uid(), no: `${prefix}/${String(start + i + 1).padStart(2, "0")}`, blockId: base?.blockId ?? lot.blockId, l: base?.l ?? 0, w: base?.w ?? 0, sqft: r2(base?.sqft ?? avg), grade: lot.grade, status: "stock", note: `Found on count ${e.date}` }));
      lot.slabs!.push(...add);
      entry.slabIds = add.map((s) => s.id);
      entry.slabs = delta;
    }
    syncLot(lot);
    entry.sqft = r2(lot.available - before);
  } else if (lot.pieces) {
    const pcs = Math.max(-slabCount(lot), delta);
    lot.pieces += pcs;
    lot.available = r2(Math.max(0, lot.available + pcs * avg));
    entry.slabs = pcs;
    entry.sqft = r2(pcs * avg);
  } else {
    // No piece count: the count is in sq ft.
    lot.available = r2(Math.max(0, lot.available + delta));
    entry.sqft = r2(delta);
  }
  if (entry.slabs || entry.sqft) lot.adjust = [...(lot.adjust ?? []), entry];
  return entry;
}

/** Closes a count: every line that differs corrects its lot. Returns the lots changed. */
export function closeCount(db: StoneDB, countId: string) {
  const c = countsOf(db).find((x) => x.id === countId);
  if (!c || c.closedOn) return 0;
  let n = 0;
  for (const ln of c.lines) {
    const lot = db.lots.find((l) => l.id === ln.lotId);
    if (!lot || ln.state !== "diff") continue;
    const d = lineDiff(ln, lot);
    if (!d) continue;
    const missingIds = tracksSlabs(lot) && ln.seen && d < 0 ? lot.slabs!.filter((s) => s.status === "stock" && !ln.seen!.includes(s.id)).map((s) => s.id).slice(0, -d) : undefined;
    adjustLot(lot, d, { date: c.date, reason: ln.reason || "Physical count", by: c.by, countId: c.id, missingIds });
    n++;
  }
  c.closedOn = today();
  return n;
}

export const countProgress = (c: StockCount) => ({ done: c.lines.filter((l) => l.state !== "pending").length, total: c.lines.length, diff: c.lines.filter((l) => l.state === "diff").length });
