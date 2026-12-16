import { r2, uid } from "./calc";
import { firmOf } from "./firms";
import type { Grade, Slab, SlabLot, StoneDB } from "./types";

export const SQCM_PER_SQFT = 929.03;
export const slabArea = (l: number, w: number) => r2((l * w) / SQCM_PER_SQFT);
export const slabNo = (prefix: string, i: number) => `${prefix}/${String(i).padStart(2, "0")}`;

export const SLAB_STATUS: Record<Slab["status"], string> = { stock: "In stock", sold: "Sold", broken: "Broken", missing: "Missing" };

/** Slabs still in stock in a lot (or its piece count when slabs are not tracked one by one). */
export const slabCount = (l: SlabLot) => (l.slabs?.length ? l.slabs.filter((x) => x.status === "stock").length : l.available > 0 ? l.pieces : 0);

export type SlabRow = Slab & { lot: SlabLot };

/** Every tracked slab with the lot it sits in, in block and slab order. */
export function allSlabs(db: StoneDB): SlabRow[] {
  const out: SlabRow[] = [];
  for (const lot of db.lots) for (const s of lot.slabs ?? []) out.push({ ...s, lot });
  return out.sort((a, b) => a.no.localeCompare(b.no, "en", { numeric: true }));
}

/** Keeps a lot's sq ft, stock and piece count in line with its slabs. Cost is left alone. */
export function syncLot(lot: SlabLot) {
  if (!lot.slabs?.length) return;
  const good = lot.slabs.filter((s) => s.status !== "broken" && s.status !== "missing");
  lot.pieces = good.length;
  lot.sqft = r2(good.reduce((a, s) => a + s.sqft, 0));
  lot.available = r2(lot.slabs.filter((s) => s.status === "stock").reduce((a, s) => a + s.sqft, 0));
}

/**
 * Shares a measured total over the good slabs, each in proportion to the size it had. Slabs are rarely perfect rectangles,
 * so the total on the measurement sheet is not length × width. Rounding stays on the last slab: the total is exact.
 */
export function shareSqft(slabs: Slab[], total: number) {
  const good = slabs.filter((s) => s.status !== "broken" && s.status !== "missing");
  if (!good.length || !(total > 0)) return;
  const was = good.reduce((a, s) => a + s.sqft, 0);
  for (const s of good) s.sqft = r2(was > 0 ? (s.sqft * total) / was : total / good.length);
  const last = good[good.length - 1];
  last.sqft = r2(last.sqft + total - good.reduce((a, s) => a + s.sqft, 0));
}

/** The measured total of a lot can be corrected while every good slab is still in stock and none is reserved. */
export const canSetSqft = (l: SlabLot) =>
  !!l.slabs?.some((s) => s.status === "stock") && l.slabs.every((s) => s.status !== "sold") && !(l.reserves ?? []).some((r) => r.slabIds.length);

/** Next free lot number, following the numbering just used (L-108 → L-109, 007 → 008). Pass the whole group's data: one series for all firms. */
export function nextLotNo(db: StoneDB, skip: string[] = []) {
  const taken = new Set([...db.lots.map((l) => l.lotNo), ...skip]);
  const last = [...skip].reverse().find((x) => /\d+$/.test(x)) ?? [...db.lots].reverse().find((l) => /\d+$/.test(l.lotNo))?.lotNo ?? "L-100";
  const m = /^(.*?)(\d+)$/.exec(last)!;
  let n = Number(m[2]);
  let no = "";
  do { n += 1; no = `${m[1]}${String(n).padStart(m[2].length, "0")}`; } while (taken.has(no));
  return no;
}

/**
 * Moves slabs into the lot with this number, creating it if needed. Cost travels with each slab
 * at its old lot's cost per sq ft. Lots left with no slabs and no invoice are removed.
 */
export function moveSlabs(db: StoneDB, ids: string[], toLotNo: string) {
  const no = toLotNo.trim();
  if (!no || !ids.length) return;
  const want = new Set(ids);
  const moving: { s: Slab; from: SlabLot }[] = [];
  for (const lot of db.lots) for (const s of lot.slabs ?? []) if (want.has(s.id) && lot.lotNo !== no) moving.push({ s, from: lot });
  if (!moving.length) return;
  // Lot numbers are per firm: look for the lot in the firm the slabs are in.
  const firm = firmOf(moving[0].from, db.settings);
  let to = db.lots.find((l) => l.lotNo === no && firmOf(l, db.settings) === firm);
  if (!to) {
    const f = moving[0].from;
    to = { ...f, id: uid(), lotNo: no, slabs: [], reserves: [], cost: 0, sqft: 0, available: 0, pieces: 0, photos: [], catalogue: false, createdAt: f.createdAt };
    db.lots.push(to);
  }
  for (const { s, from } of moving) {
    // Slabs only move forward: slabs already at the depot never go into a lot that is still at the unit.
    if (from.site === "depot" && to.site === "unit") continue;
    const rate = from.sqft > 0 ? from.cost / from.sqft : 0;
    const share = s.status === "broken" ? 0 : Math.round(rate * s.sqft);
    from.slabs = (from.slabs ?? []).filter((x) => x.id !== s.id);
    from.cost = Math.max(0, from.cost - share);
    to.slabs = [...(to.slabs ?? []), s];
    to.cost += share;
    // A reserved slab stays reserved for the same customer in its new lot.
    const res = from.reserves?.find((r) => r.slabIds.includes(s.id));
    if (res) {
      res.slabIds = res.slabIds.filter((id) => id !== s.id);
      from.reserves = from.reserves!.filter((r) => r.slabIds.length);
      const there = (to.reserves ?? []).find((r) => r.customerId === res.customerId);
      if (there) there.slabIds.push(s.id);
      else to.reserves = [...(to.reserves ?? []), { ...res, id: uid(), slabIds: [s.id] }];
    }
  }
  const touched = new Set([to, ...moving.map((m) => m.from)]);
  for (const l of touched) syncLot(l);
  const billed = new Set(db.sales.flatMap((x) => x.lines.map((ln) => ln.lotId)));
  db.lots = db.lots.filter((l) => !(touched.has(l) && l.slabs && !l.slabs.length && !billed.has(l.id)));
}

/**
 * Gives a lot that was stocked before slab tracking one record per slab, sharing its stock evenly.
 * When part of the lot was already sold by sq ft, that part becomes slabs marked sold (with no invoice), so the
 * lot keeps its size, slab count and cost per sq ft: its stock value and the cost of earlier sales do not change.
 */
export function splitLot(lot: SlabLot, prefix: string, grade: Grade = lot.grade) {
  const total = Math.max(lot.sqft, lot.available);
  const sold = Math.max(0, total - lot.available);
  const part = sold > 0.01 && lot.available > 0.01;
  const pieces = Math.max(part ? 2 : 1, lot.pieces || 1);
  const nSold = part ? Math.min(pieces - 1, Math.max(1, Math.round((pieces * sold) / total))) : 0;
  const nStock = pieces - nSold;
  const each = r2(lot.available / nStock);
  const eachSold = nSold ? r2(sold / nSold) : 0;
  lot.slabs = Array.from({ length: pieces }, (_, i) => ({ id: uid(), no: slabNo(prefix, i + 1), blockId: lot.blockId, l: 0, w: 0, sqft: i < nSold ? eachSold : each, grade, status: (i < nSold ? "sold" : "stock") as Slab["status"] }));
  if (!nSold) lot.sqft = r2(Math.max(lot.sqft, each * nStock));
  syncLot(lot);
}

/**
 * Puts sq ft back into a lot that has slab records, for an invoice line billed by sq ft before the lot had them
 * (invoice cancelled or edited): its slabs marked sold with no invoice come back first, any rest as one slab.
 */
export function returnSqft(lot: SlabLot, sqft: number) {
  if (!lot.slabs?.length) { lot.available += sqft; return; }
  let left = sqft;
  for (const x of lot.slabs) if (left > 0.01 && x.status === "sold" && !x.saleId) { x.status = "stock"; left -= x.sqft; }
  if (left > 0.01) {
    const n = lot.slabs.reduce((m, x) => Math.max(m, Number(/\/(\d+)$/.exec(x.no)?.[1] ?? 0)), 0) + 1;
    lot.slabs.push({ id: uid(), no: slabNo(lot.slabs[0].no.replace(/\/\d+$/, "") || lot.lotNo, n), blockId: lot.blockId, l: 0, w: 0, sqft: r2(left), grade: lot.grade, status: "stock" });
  }
  syncLot(lot);
}

/** "BL-001/01–06, BL-001/09" for invoices and messages. */
export function slabRange(nos: string[]) {
  const sorted = [...nos].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    const m = /^(.*\/)(\d+)$/.exec(sorted[i]);
    let j = i;
    if (m) while (j + 1 < sorted.length && sorted[j + 1] === `${m[1]}${String(Number(m[2]) + (j + 1 - i)).padStart(m[2].length, "0")}`) j++;
    parts.push(j > i ? `${sorted[i]}–${/(\d+)$/.exec(sorted[j])![1]}` : sorted[i]);
    i = j + 1;
  }
  return parts.join(", ");
}
