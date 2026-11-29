// What must be filled before a record is saved, worked out from how the stone trade bills and moves stone.
//
// Blocks are priced per tonne or per CBM, so the size (L × W × H) and the rate are always needed: the size gives the volume
// and the volumetric weight, the rate gives the value. Freight is the next biggest cost on a block, so it must be entered
// whenever the block travels, or the "no separate freight" box ticked (delivered price, seller paid, own vehicle).
// A block leaving a quarry must travel with an e-Rawanna (Rajasthan Minor Mineral Concession Rules) and a vehicle number;
// a sale needs a customer, an invoice number, HSN, quantity and rate on every line, and the vehicle for the e-way bill.
// Blocks already processed or sold only need their number and quality, so old records can still be corrected.

import type { Block, Sale } from "./types";

/** Heaviest block a quarry crane and a gang saw take, about. Anything heavier is almost always a typo (500 for 50). */
export const MAX_BLOCK_T = 40;
const MAX_BLOCK_CBM = 16; // ≈ 43 t of marble

/** A weight or size that can't be a single block, or "". */
export function blockSizeProblem(b: Pick<Block, "l" | "w" | "h" | "tonnes" | "billedTonnes">): string {
  const t = Math.max(b.tonnes || 0, b.billedTonnes || 0);
  if (t > MAX_BLOCK_T) return `${t} t is more than any single block (about ${MAX_BLOCK_T} t at most). Check the weight.`;
  if ((b.l * b.w * b.h) / 1e6 > MAX_BLOCK_CBM) return "The size is larger than any single block. Check length, width and height (in the unit picked).";
  return "";
}

/** Statuses where a block can still be changed in full. Later on only its number and quality are checked. */
const OPEN: Block["status"][] = ["at_mine", "godown"];

export type BlockCheck = { costs: boolean };

/** A field of the block form that has a problem, with the message to show next to it. */
export type BlockProblem = { field: "no" | "variety" | "mine" | "date" | "size" | "supplierId" | "invoiceNo" | "weight" | "rate" | "importCost" | "eRawanna" | "vehicleNo" | "freight" | "godown"; msg: string };

/** Every missing must-have on a block, in form order, so the form can mark all of them at once. */
export function blockProblems(b: Block, o: BlockCheck): BlockProblem[] {
  const out: BlockProblem[] = [];
  const add = (field: BlockProblem["field"], msg: string) => out.push({ field, msg });
  if (!b.no.trim()) add("no", "Enter the block number painted on the block.");
  if (!b.variety.trim()) add("variety", "Pick or type the stone quality.");
  if (!OPEN.includes(b.status)) return out;
  const own = b.source === "own_mine", imp = b.source === "import";
  if (own && !b.mine.trim()) add("mine", "Choose the quarry the block came from.");
  if (!b.date) add("date", own ? "Enter the date the block was extracted." : "Enter the date on the bill.");
  if (!(b.l > 0 && b.w > 0 && b.h > 0)) add("size", "Enter length, width and height. They give the volume (CBM) and the volumetric weight.");
  else { const size = blockSizeProblem(b); if (size) add(size.includes("weight") ? "weight" : "size", size); }
  if (!own && !imp) {
    if (!b.supplierId) add("supplierId", "Choose the supplier.");
    if (!b.invoiceNo.trim()) add("invoiceNo", "Enter the supplier's bill / invoice no.");
    if (!b.billedTonnes && !b.tonnes) add("weight", "Enter the billed weight.");
  }
  if (o.costs) {
    if (own && !(b.rate > 0)) add("rate", "Enter the extraction cost per tonne.");
    if (!own && !imp && !(b.rate > 0)) add("rate", "Enter the block price (rate per tonne or per CBM).");
    if (imp && !(b.importCost > 0)) add("importCost", "Enter the landed cost of this block.");
  }
  // Once the block has left the quarry it has travelled: papers and freight.
  if (b.status !== "at_mine") {
    if (!imp && !b.eRawanna.trim()) add("eRawanna", "Enter the e-Rawanna no. It must travel with every vehicle carrying stone.");
    if (!imp && !b.vehicleNo.trim()) add("vehicleNo", "Enter the vehicle no.");
    if (o.costs && !imp && !b.freightIncl && !(b.freight > 0)) add("freight", "Enter the freight, or tick “No separate freight”.");
    if (b.status === "godown" && !b.godown) add("godown", "Choose the godown the block lies in.");
  }
  return out;
}

/** The first missing must-have on a block, or "" when it can be saved. */
export function blockMissing(b: Block, o: BlockCheck): string {
  return blockProblems(b, o)[0]?.msg ?? "";
}

/** The first missing must-have on a sale invoice, or "". */
export function saleMissing(s: Sale, o: { blocks: boolean }): string {
  if (!s.customerId && !s.toFirm) return "Choose a customer";
  if (!s.invoiceNo.trim()) return "Enter the invoice no.";
  if (!s.date) return "Enter the invoice date";
  if (!s.hsn) return "Choose the HSN";
  if (!s.lines.length) return o.blocks ? "Add at least one lot or block" : "Add at least one lot";
  if (s.lines.some((l) => !(l.sqft > 0))) return "Enter the quantity on every line";
  if (s.lines.some((l) => !(l.rate > 0))) return "Enter the rate on every line";
  if (!s.vehicleNo.trim()) return "Enter the vehicle no. (needed on the e-way bill)";
  if (s.freightBy !== "customer" && !(s.freight > 0)) return "Enter the freight, or tick “No freight on this bill”";
  return "";
}
