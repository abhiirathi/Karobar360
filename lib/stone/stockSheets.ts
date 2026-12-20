// Blocks, slabs and sales invoices as tables, for Export to Excel or PDF. The rows passed in are the ones on the screen.
import { blockCost, cbm, isInternal, lineValue, nt, r2, saleTotals } from "./calc";
import { lotAliases } from "./aliases";
import { blockFullCost } from "./breakup";
import { lotUnit } from "./costing";
import { isDirectBlock } from "./directblock";
import { isDirect, lotTonnes } from "./directlot";
import { factoryName, factoryStock } from "./factories";
import { STATUS_LABEL, whereIs } from "./godowns";
import { freeCount, freeSqft, reservedCount, reservedSqft } from "./reserve";
import type { Sheet } from "./sheetExport";
import { SLAB_STATUS, slabCount, type SlabRow } from "./slabs";
import type { Block, Sale, SlabLot, StoneDB } from "./types";

const t3 = (n: number) => Math.round(n * 1000) / 1000;
const cm = (n: number) => (n ? Math.round(n * 10) / 10 : null);
const nums = (s: Sheet, names: string[]) => names.map((n) => s.head.indexOf(n)).filter((i) => i >= 0);

/** Picks the columns by their heading: which are money, dates and totals, and which go on the PDF. */
const shape = (s: Sheet, o: { money?: string[]; dates?: string[]; total?: string[]; pdf?: string[] }): Sheet => ({
  ...s, money: nums(s, o.money ?? []), dates: nums(s, o.dates ?? []), total: nums(s, o.total ?? []), ...(o.pdf ? { pdf: nums(s, o.pdf) } : {}),
});

/** `root` is the whole group (suppliers, cutting costs); without `costs` no price is written. */
export function blocksSheet(root: StoneDB, blocks: Block[], costs: boolean): Sheet {
  const party = (id?: string) => (id ? root.parties.find((p) => p.id === id)?.company ?? "" : "");
  const head = ["Block no.", "Quality", "Alias names", "Stone", "Grade", "Status", "Factory", "Where", "Supplier / mine", "Date", "Received", "Length cm", "Width cm", "Height cm", "Size cm", "CBM", "Weight t", "Weighed", "Bill no.", "Vehicle no.", "e-Rawanna", "Defects", "Notes", ...(costs ? ["Cost ₹", "Cost ₹/t"] : [])];
  const rows = blocks.map((b) => {
    const w = b.tonnes || b.billedTonnes, none = isDirectBlock(b) && !blockCost(b), cost = costs && !none ? blockFullCost(root, b) : null;
    return [
      b.no, b.variety, (b.aliases ?? []).join(", "), b.stoneType, b.grade, STATUS_LABEL[b.status] ?? b.status, factoryName(root, b), whereIs(b), b.source === "own_mine" ? b.mine || "Own quarry" : party(b.supplierId) || b.mine,
      b.date || null, b.receivedOn || null, cm(b.l), cm(b.w), cm(b.h), b.l ? `${cm(b.l)} x ${cm(b.w)} x ${cm(b.h)}` : "", t3(cbm(b)) || null, w ? t3(w) : null, b.tonnes ? "Yes" : "No", b.invoiceNo, b.vehicleNo, b.eRawanna, b.defects, b.notes,
      ...(costs ? [cost === null ? null : r2(cost), cost === null || !w ? null : r2(cost / w)] : []),
    ];
  });
  return shape({ name: "Blocks", head, rows }, {
    money: ["Cost ₹", "Cost ₹/t"], dates: ["Date", "Received"], total: ["CBM", "Weight t", "Cost ₹"],
    pdf: ["Block no.", "Quality", "Grade", "Status", "Factory", "Where", "Supplier / mine", "Received", "Size cm", "CBM", "Weight t", "Cost ₹"],
  });
}

/** How many blocks are available at each factory. */
export function factorySheet(root: StoneDB, blocks: Block[]): Sheet {
  return shape({ name: "By factory", head: ["Factory", "Blocks available", "Weight t", "Qualities"], rows: factoryStock(root, blocks).map((r) => [r.name || "No factory name", r.blocks, t3(r.tonnes), r.qualities]) }, { total: ["Blocks available", "Weight t"] });
}

export function lotsSheet(root: StoneDB, lots: SlabLot[], costs: boolean): Sheet {
  const head = ["Lot", "Block no.", "Quality", "Alias names", "Stone", "Thickness mm", "Finish", "Grade", "Slabs free", "Sq ft free", "Slabs reserved", "Sq ft reserved", "Slabs in stock", "Sq ft in stock", "Weight t", "Where", "Rack", "Date", "List price ₹/sq ft", ...(costs ? ["Cost ₹/sq ft", "Stock at cost ₹"] : [])];
  const rows = lots.map((l) => {
    const none = isDirect(l) && !l.cost, unit = costs && !none ? lotUnit(root, l) : null;
    return [
      l.lotNo, root.blocks.find((b) => b.id === l.blockId)?.no ?? "", l.variety, lotAliases(root, l).join(", "), l.stoneType, l.thicknessMm, l.finish, l.grade,
      freeCount(l), r2(freeSqft(l)), reservedCount(l) || null, reservedSqft(l) || null, slabCount(l), r2(l.available), t3(lotTonnes(l, l.available, root.settings.density || 2.7)), l.site === "depot" ? "Depot" : "Unit", l.location, l.createdAt || null, l.listRate || null,
      ...(costs ? [unit === null ? null : r2(unit), unit === null ? null : r2(unit * l.available)] : []),
    ];
  });
  return shape({ name: "Slab lots", head, rows }, {
    money: ["List price ₹/sq ft", "Cost ₹/sq ft", "Stock at cost ₹"], dates: ["Date"], total: ["Slabs free", "Sq ft free", "Slabs reserved", "Sq ft reserved", "Slabs in stock", "Sq ft in stock", "Weight t", "Stock at cost ₹"],
    pdf: ["Lot", "Block no.", "Quality", "Thickness mm", "Finish", "Grade", "Slabs in stock", "Sq ft in stock", "Sq ft reserved", "Where", "Rack", "Date", "List price ₹/sq ft"],
  });
}

/** One row per slab. `held` names the customer a slab is reserved for. */
export function slabsSheet(root: StoneDB, rows: SlabRow[], held: (id: string) => string): Sheet {
  const head = ["Slab", "Lot", "Block no.", "Quality", "Alias names", "Thickness mm", "Finish", "Grade", "Length cm", "Width cm", "Size cm", "Sq ft", "Status", "Reserved for", "Where", "Rack", "Note"];
  return shape({
    name: "Slabs", head, rows: rows.map((r) => [
      r.no, r.lot.lotNo, root.blocks.find((b) => b.id === r.blockId)?.no ?? "", r.lot.variety, lotAliases(root, r.lot).join(", "), r.lot.thicknessMm, r.lot.finish, r.grade, cm(r.l), cm(r.w), r.l && r.w ? `${cm(r.l)} x ${cm(r.w)}` : "", r2(r.sqft),
      SLAB_STATUS[r.status], held(r.id), r.lot.site === "depot" ? "Depot" : "Unit", r.lot.location, r.note ?? "",
    ]),
  }, { total: ["Sq ft"], pdf: ["Slab", "Lot", "Block no.", "Quality", "Thickness mm", "Finish", "Grade", "Size cm", "Sq ft", "Status", "Reserved for", "Where", "Rack"] });
}

const qty = (s: Sale) => {
  const t = s.lines.filter((l) => l.blockId).reduce((a, l) => a + l.sqft, 0), q = s.lines.filter((l) => !l.blockId).reduce((a, l) => a + l.sqft, 0);
  return [q ? `${r2(q).toLocaleString("en-IN")} sq ft` : "", t ? `${nt(t)} t` : ""].filter(Boolean).join(" + ");
};

export type SaleInfo = { /** State code of the firm that billed it. */ state: (s: Sale) => string; /** Still to be paid. */ open: (s: Sale) => number };

/** One row per invoice, with the figures printed on it. The cash part is never on an invoice, so it is not here either. */
export function salesSheet(root: StoneDB, sales: Sale[], info: SaleInfo): Sheet {
  const head = ["Invoice no.", "Date", "Customer", "City", "GSTIN", "Items", "Qty", "HSN", "Freight ₹", "Taxable ₹", "GST %", "CGST ₹", "SGST ₹", "IGST ₹", "Round off ₹", "Total ₹", "Due ₹", "Payment", "Vehicle no.", "e-Way bill", "IRN"];
  const rows = sales.map((s) => {
    const c = root.parties.find((p) => p.id === s.customerId), st = info.state(s), t = saleTotals(s, st, c?.state ?? st), total = Math.round(t.total), due = info.open(s);
    return [
      s.invoiceNo, s.date, c?.company ?? "", [c?.city, c?.intl ? c.country : ""].filter(Boolean).join(", "), c?.gstin ?? "",
      s.lines.map((l) => (l.blockId ? `Block ${root.blocks.find((b) => b.id === l.blockId)?.no ?? ""}` : `Lot ${root.lots.find((x) => x.id === l.lotId)?.lotNo ?? "removed"}`)).join(", "), qty(s), s.hsn,
      r2(s.freight) || null, r2(t.taxable), s.gstRate, r2(t.cgst) || null, r2(t.sgst) || null, r2(t.igst) || null, r2(total - t.total) || null, total, isInternal(s) ? null : due >= 1 ? r2(due) : null,
      isInternal(s) ? "Stock move" : due < 1 ? "Received" : due < total - 0.5 ? "Part paid" : "Due", s.vehicleNo, s.ewayBill, s.irn ?? "",
    ];
  });
  return shape({ name: "Invoices", head, rows }, {
    money: ["Freight ₹", "Taxable ₹", "CGST ₹", "SGST ₹", "IGST ₹", "Round off ₹", "Total ₹", "Due ₹"], dates: ["Date"], total: ["Freight ₹", "Taxable ₹", "CGST ₹", "SGST ₹", "IGST ₹", "Total ₹", "Due ₹"],
    pdf: ["Invoice no.", "Date", "Customer", "City", "Items", "Qty", "Taxable ₹", "CGST ₹", "SGST ₹", "IGST ₹", "Total ₹", "Due ₹", "Payment"],
  });
}

/** One row per line of the invoices: the stone sold, quantity, rate and amount. */
export function saleLinesSheet(root: StoneDB, sales: Sale[]): Sheet {
  const head = ["Invoice no.", "Date", "Customer", "Block / lot", "Quality", "Description", "Slabs", "HSN", "Qty", "Unit", "Rate ₹", "Amount ₹"];
  const rows: Sheet["rows"] = sales.flatMap((s) => {
    const who = root.parties.find((p) => p.id === s.customerId)?.company ?? "";
    return [
      ...s.lines.map((l) => {
        const b = root.blocks.find((x) => x.id === l.blockId), lot = root.lots.find((x) => x.id === l.lotId);
        return [
          s.invoiceNo, s.date, who, b ? b.no : lot?.lotNo ?? "", b?.variety ?? lot?.variety ?? "", b ? `Rough block, ${cm(b.l)} x ${cm(b.w)} x ${cm(b.h)} cm` : lot ? `${lot.thicknessMm} mm ${lot.finish}` : "", l.slabIds?.length || null, s.hsn,
          t3(l.tonnes != null ? l.tonnes : l.sqft), l.blockId || l.tonnes != null ? "t" : "sq ft", l.rate, r2(lineValue(l)),
        ];
      }),
      ...(s.freight > 0 ? [[s.invoiceNo, s.date, who, "", "", "Freight", null, "9965", null, "", null, r2(s.freight)]] : []),
    ];
  });
  return shape({ name: "Items sold", head, rows }, { money: ["Rate ₹", "Amount ₹"], dates: ["Date"], total: ["Amount ₹"] });
}
