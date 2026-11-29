// What must be filled before a record is saved, worked out from how the stone trade bills and moves stone.
//
// Blocks are priced per tonne or per CBM, so the size (L × W × H) and the rate are always needed: the size gives the volume
// and the volumetric weight, the rate gives the value. Freight is the next biggest cost on a block, so it must be entered
// whenever the block travels, or the "no separate freight" box ticked (delivered price, seller paid, own vehicle).
// A block leaving a quarry must travel with an e-Rawanna (Rajasthan Minor Mineral Concession Rules) and a vehicle number;
// a sale needs a customer, an invoice number, HSN, quantity and rate on every line, and the vehicle for the e-way bill.
// Blocks already processed or sold only need their number and quality, so old records can still be corrected.

import type { Block, Sale } from "./types";

/** Statuses where a block can still be changed in full. Later on only its number and quality are checked. */
const OPEN: Block["status"][] = ["at_mine", "godown"];

export type BlockCheck = { costs: boolean };

/** The first missing must-have on a block, or "" when it can be saved. */
export function blockMissing(b: Block, o: BlockCheck): string {
  if (!b.no.trim()) return "Enter the block number painted on the block.";
  if (!b.variety.trim()) return "Pick or type the stone quality.";
  if (!OPEN.includes(b.status)) return "";
  const own = b.source === "own_mine", imp = b.source === "import";
  if (own && !b.mine.trim()) return "Choose the quarry the block came from.";
  if (!b.date) return own ? "Enter the date the block was extracted." : "Enter the date on the bill.";
  if (!(b.l > 0 && b.w > 0 && b.h > 0)) return "Enter length, width and height. They give the volume (CBM) and the volumetric weight.";
  if (!own && !imp) {
    if (!b.supplierId) return "Choose the supplier.";
    if (!b.invoiceNo.trim()) return "Enter the supplier's bill / invoice no.";
    if (!b.billedTonnes && !b.tonnes) return "Enter the billed weight.";
  }
  if (o.costs) {
    if (own && !(b.rate > 0)) return "Enter the extraction cost per tonne.";
    if (!own && !imp && !(b.rate > 0)) return "Enter the block price (rate per tonne or per CBM).";
    if (imp && !(b.importCost > 0)) return "Enter the landed cost of this block.";
  }
  // Once the block has left the quarry it has travelled: papers and freight.
  if (b.status !== "at_mine") {
    if (!imp && !b.eRawanna.trim()) return "Enter the e-Rawanna no. It must travel with every vehicle carrying stone.";
    if (!imp && !b.vehicleNo.trim()) return "Enter the vehicle no.";
    if (o.costs && !imp && !b.freightIncl && !(b.freight > 0)) return "Enter the freight, or tick “No separate freight”.";
    if (b.status === "godown" && !b.godown) return "Choose the godown the block lies in.";
  }
  return "";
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
