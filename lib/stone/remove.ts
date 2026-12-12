// Deleting entries. Only the owner / admin may delete; an entry that later entries depend on is refused
// with the reason, so those are deleted first. Each `…Why` returns null when the entry can go.
import { paymentsOf } from "./ledger";
import { removeInward, spreadJobCost, tripLocked } from "./jobout";
import type { Block, JobOrder, Sale, SlabLot, StoneDB } from "./types";

const paidAgainst = (db: StoneDB, kind: string, id: string) => paymentsOf(db).some((x) => x.doc?.kind === kind && x.doc.id === id);

/** A lot's slabs are untouched: none sold, reserved, moved or on an invoice. */
export const lotUsed = (db: StoneDB, l: SlabLot) => tripLocked(db, l.id) || (l.trail ?? []).length > 0;

export function saleWhy(db: StoneDB, s: Sale): string | null {
  if (paidAgainst(db, "sale", s.id)) return "Receipts are recorded against this invoice. Delete them in Accounts → Customers first.";
  return null;
}

/** Blocks of a purchase that can no longer be taken back: cut, sold or with slabs back from the job worker. */
export function purchaseWhy(db: StoneDB, blocks: Block[]): string | null {
  const stuck = blocks.filter((b) => !(b.status === "godown" || (b.status === "processing" && b.jw && !b.jw.inwards.length && b.jw.note === "Direct from the supplier")));
  if (stuck.length) return `Block ${stuck.map((b) => b.no).join(", ")} ${stuck.length > 1 ? "are" : "is"} no longer in the godown (sent, cut or sold). Undo those entries first.`;
  if (blocks.some((b) => paidAgainst(db, "purchase", b.purchaseId || b.id) || paidAgainst(db, "purchase", b.id))) return "Payments are recorded against this purchase. Delete them in Accounts → Suppliers first.";
  return null;
}

export function lotWhy(db: StoneDB, l: SlabLot): string | null {
  if (db.sales.some((s) => s.lines.some((x) => x.lotId === l.id))) return "This lot is on an invoice. Cancel the invoice first.";
  if ((l.reserves ?? []).length) return "Slabs of this lot are reserved for a customer. Release them first.";
  if ((l.slabs ?? []).some((s) => s.status !== "stock" && s.status !== "broken")) return "Some slabs of this lot are sold or moved. Undo those first.";
  if ((l.trail ?? []).length) return "This lot came by a transfer between firms and can't be deleted.";
  if (l.blockId && db.jobs.some((j) => j.blockId === l.blockId)) return "This lot is from your own saw. Open the block's lots and press Delete cutting entry.";
  if (l.source === "purchase" && paidAgainst(db, "slabbuy", l.id)) return "Payments are recorded against this slab bill. Delete them in Accounts → Suppliers first.";
  return null;
}
/** Removes a lot; a lot that came back from a job worker removes that trip too. */
export function deleteLot(d: StoneDB, id: string) {
  const l = d.lots.find((x) => x.id === id);
  if (!l || lotWhy(d, l)) return false;
  const b = d.blocks.find((x) => x.jw?.inwards.some((t) => t.lotId === id));
  const t = b?.jw?.inwards.find((x) => x.lotId === id);
  if (b && t) return removeInward(d, b.id, t.id);
  d.lots = d.lots.filter((x) => x.id !== id);
  if (b) spreadJobCost(d, b.id);
  return true;
}

/** Own-saw cutting of a block: every lot it made must be untouched. */
export function cuttingWhy(db: StoneDB, blockId: string): string | null {
  const used = db.lots.filter((l) => l.blockId === blockId && (lotUsed(db, l) || db.sales.some((s) => s.lines.some((x) => x.lotId === l.id))));
  if (used.length) return `Lot ${used.map((l) => l.lotNo).join(", ")} already has slabs sold, reserved or moved. Undo those first.`;
  return null;
}
export function deleteCutting(d: StoneDB, blockId: string) {
  if (cuttingWhy(d, blockId)) return false;
  d.lots = d.lots.filter((l) => l.blockId !== blockId);
  d.jobs = d.jobs.filter((j) => j.blockId !== blockId);
  const b = d.blocks.find((x) => x.id === blockId);
  if (b) b.status = "processing";
  return true;
}

/** A block entered on its own (not on a purchase bill): refused once it is cut, sent, sold or paid for. */
export function blockWhy(db: StoneDB, b: Block): string | null {
  if (db.lots.some((l) => l.blockId === b.id)) return "Slab lots are made from this block. Delete those first.";
  if (db.sales.some((s) => s.lines.some((x) => x.blockId === b.id))) return "This block is on an invoice. Cancel the invoice first.";
  if (b.jw) return "This block is at a job worker. Take it back first (Job work → At job worker).";
  if (paidAgainst(db, "purchase", b.purchaseId || b.id)) return "Payments are recorded against this block's bill. Delete them first.";
  return null;
}

/** A stock count still open: deleting it also removes lots added during it, if they are untouched. Closed counts already corrected stock. */
export function countWhy(db: StoneDB, id: string): string | null {
  const c = (db.counts ?? []).find((x) => x.id === id);
  if (!c) return null;
  if (c.closedOn) return "This count is closed and has already corrected stock. Undo single lots with Adjust stock instead.";
  const used = c.added.map((x) => db.lots.find((l) => l.id === x)).filter((l): l is SlabLot => !!l && !!lotWhy(db, l));
  if (used.length) return `Lot ${used.map((l) => l.lotNo).join(", ")} added in this count is already used. Undo that first.`;
  return null;
}
export function deleteCount(d: StoneDB, id: string) {
  const c = (d.counts ?? []).find((x) => x.id === id);
  if (!c || countWhy(d, id)) return false;
  const added = new Set(c.added);
  d.lots = d.lots.filter((l) => !added.has(l.id));
  d.counts = (d.counts ?? []).filter((x) => x.id !== id);
  return true;
}

/** A quarry cost entry: refused while payments are recorded against its bill. */
export function mineCostWhy(db: StoneDB, id: string): string | null {
  return paidAgainst(db, "minecost", id) ? "Payments are recorded against this quarry bill. Delete them in Accounts → Suppliers first." : null;
}

/** A job work order: only while nothing has happened on it yet (no cutting, dispatch or bill). */
export function jobOrderWhy(o: JobOrder): string | null {
  if (o.bills.length || o.dispatches.length || o.blocks.some((b) => b.status !== "expected" && b.status !== "in_yard")) return "Cutting, dispatch or a bill is recorded on this order. Delete those first.";
  return null;
}
