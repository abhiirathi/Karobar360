// Excel template for bringing a company's existing records into Sankhya OS, and the code that reads
// a filled-in copy back. One sheet per kind of record; rows are matched to existing records by their
// natural key (block no., lot no., invoice no., party name…) so uploading the same file twice updates
// instead of duplicating. Runs in the browser; exceljs is loaded only when needed.
import type ExcelJS from "exceljs";
import { cleanAliases } from "./aliases";
import { STATES, cbm, r2, uid } from "./calc";
import { factoryNamed, placeAt } from "./factories";
import { firmStage, firmsOf, type FirmStage } from "./firms";
import { godowns } from "./godowns";
import { slabArea, splitLot, syncLot } from "./slabs";
import { STORE_CATS } from "./stores";
import type { Block, BlockStatus, Grade, MineCost, MineCostCat, Party, PartyKind, Sale, SaleLine, SlabLot, StoneDB, StoneType, StoreItem, StoreMove, Worker } from "./types";

type Kind = "text" | "num" | "date" | "list";
export type ColDef = { h: string; key: string; kind?: Kind; req?: boolean; opts?: [string, string][]; eg: string; w?: number; note?: string; /** Other headings read as this column: older templates, our own exports. */ also?: string[] };
export type SheetDef = { name: string; about: string; cols: ColDef[] };

const STONES: [string, string][] = [["Marble", "marble"], ["Granite", "granite"], ["Sandstone", "sandstone"], ["Quartzite", "quartzite"], ["Onyx", "onyx"], ["Other", "other"]];
const GRADES: [string, string][] = [["A", "A"], ["B", "B"], ["C", "C"], ["Commercial", "Commercial"]];
const YESNO: [string, string][] = [["Yes", "yes"], ["No", "no"]];
const PARTY_KINDS: [string, PartyKind][] = [["Customer", "customer"], ["Supplier", "supplier"], ["Vendor", "vendor"], ["Transporter", "transporter"], ["Job worker", "jobworker"], ["Quality", "quality"], ["Godown", "godown"], ["Factory", "factory"], ["Mine", "mine"]];
const BLOCK_STATUS: [string, BlockStatus][] = [["In godown", "godown"], ["At mine", "at_mine"], ["On saw / processing", "processing"], ["Processed", "processed"], ["Sold", "sold"], ["Written off", "written_off"]];
const SOURCES: [string, string][] = [["Purchase", "purchase"], ["Own mine", "own_mine"], ["Import", "import"]];
const MINE_CATS: [string, MineCostCat][] = [["Diesel", "diesel"], ["Power", "power"], ["Wire saw", "wire"], ["Machine hire", "machine"], ["Consumables", "consumables"], ["Labour", "labour"], ["Tools", "tools"], ["Maintenance", "maintenance"], ["Loading", "loading"], ["Royalty", "royalty"], ["Rent", "rent"], ["Other", "other"]];
const UNITS: [string, string][] = [["cm", "cm"], ["inch", "in"], ["feet", "ft"]];
const TO_CM: Record<string, number> = { cm: 1, in: 2.54, ft: 30.48 };
const STORE_OPTS: [string, string][] = STORE_CATS.map((c) => [c.label, c.key]);

export const SHEETS: SheetDef[] = [
  {
    name: "Masters", about: "Customers, suppliers, vendors and transporters. Also stone qualities, godowns and your own mines (name only).",
    cols: [
      { h: "Type", key: "kind", kind: "list", req: true, opts: PARTY_KINDS, eg: "Customer", w: 14 },
      { h: "Company / firm name", key: "company", req: true, eg: "Shree Shyam Marbles", w: 28 },
      { h: "Contact person", key: "name", eg: "Ramesh Agarwal", w: 20 },
      { h: "Mobile", key: "phone", eg: "9829012345", w: 14 },
      { h: "WhatsApp", key: "whatsapp", eg: "9829012345", w: 14 },
      { h: "Email", key: "email", eg: "ramesh@example.com", w: 24 },
      { h: "GSTIN", key: "gstin", eg: "08ABCDE1234F1Z5", w: 18 },
      { h: "PAN", key: "pan", eg: "ABCDE1234F", w: 13 },
      { h: "Address", key: "billing", eg: "RIICO Phase 2", w: 26 },
      { h: "City", key: "city", eg: "Kishangarh", w: 14 },
      { h: "State", key: "state", kind: "list", opts: Object.entries(STATES).map(([k, v]) => [v, k]), eg: "Rajasthan", w: 16 },
      { h: "Pincode", key: "pincode", eg: "305801", w: 10 },
      { h: "Credit days", key: "creditDays", kind: "num", eg: "30", w: 11 },
      { h: "Credit limit ₹", key: "creditLimit", kind: "num", eg: "500000", w: 14 },
      { h: "Stone type", key: "stoneType", kind: "list", opts: STONES, eg: "", w: 12, note: "Only for qualities." },
      { h: "Lease no", key: "leaseNo", eg: "", w: 14, note: "Only for your own mines." },
      { h: "Notes", key: "notes", eg: "", w: 24 },
    ],
  },
  {
    name: "Blocks", about: "Every block you hold now, or bought recently. One row per block.",
    cols: [
      { h: "Block no", key: "no", req: true, eg: "MK-101", w: 12 },
      { h: "Quality", key: "variety", req: true, eg: "Makrana White", w: 18, also: ["Variety"] },
      { h: "Alias names", key: "aliases", eg: "Kishangarh White, Super White", w: 26, note: "Other names this stone is sold by, with a comma between them." },
      { h: "Stone type", key: "stoneType", kind: "list", opts: STONES, eg: "Marble", w: 12 },
      { h: "Source", key: "source", kind: "list", opts: SOURCES, eg: "Purchase", w: 12 },
      { h: "Supplier", key: "supplier", eg: "Rajasthan Minerals", w: 22, note: "Same name as in Masters. New names are added as suppliers. With a supplier, the block's price is added to what you owe them." },
      { h: "Mine / quarry", key: "mine", eg: "Makrana", w: 16 },
      { h: "Date", key: "date", kind: "date", eg: "25/11/2026", w: 12 },
      { h: "Length", key: "l", kind: "num", eg: "280", w: 10, also: ["Length cm"] },
      { h: "Width", key: "w", kind: "num", eg: "160", w: 10, also: ["Width cm"] },
      { h: "Height", key: "h", kind: "num", eg: "150", w: 10, also: ["Height cm"] },
      { h: "Size in", key: "unit", kind: "list", opts: UNITS, eg: "cm", w: 9, note: "cm, inch or feet. Empty means cm." },
      { h: "Weight tonnes", key: "tonnes", kind: "num", eg: "18.2", w: 12, note: "Leave empty if not weighed: it is worked out from the size.", also: ["Weight t"] },
      { h: "Rate ₹", key: "rate", kind: "num", eg: "9500", w: 10 },
      { h: "Rate per", key: "rateBasis", kind: "list", opts: [["Tonne", "tonne"], ["CBM", "cbm"]], eg: "Tonne", w: 10 },
      { h: "Royalty ₹", key: "royalty", kind: "num", eg: "5460", w: 11 },
      { h: "Freight ₹", key: "freight", kind: "num", eg: "6000", w: 11 },
      { h: "Grade", key: "grade", kind: "list", opts: GRADES, eg: "A", w: 10 },
      { h: "Status", key: "status", kind: "list", opts: BLOCK_STATUS, eg: "In godown", w: 16 },
      { h: "Godown", key: "godown", eg: "Main yard", w: 14 },
      { h: "Factory", key: "factory", eg: "Balaji Marble Factory", w: 22, note: "The factory where the block is placed. New names are added to Masters." },
      { h: "Supplier bill no", key: "invoiceNo", eg: "RM/2026/118", w: 16, also: ["Bill no"] },
      { h: "Vehicle no", key: "vehicleNo", eg: "RJ01GA1234", w: 14 },
      { h: "Notes", key: "notes", eg: "", w: 22 },
    ],
  },
  {
    name: "Slab stock", about: "Slab lots in stock at the unit or depot. One row per lot.",
    cols: [
      { h: "Lot no", key: "lotNo", req: true, eg: "L-2026-041", w: 14 },
      { h: "Quality", key: "variety", req: true, eg: "Makrana White", w: 18, also: ["Variety"] },
      { h: "Alias names", key: "aliases", eg: "Kishangarh White, Super White", w: 26, note: "Other names this stone is sold by, with a comma between them." },
      { h: "Stone type", key: "stoneType", kind: "list", opts: STONES, eg: "Marble", w: 12 },
      { h: "Thickness mm", key: "thicknessMm", kind: "num", eg: "18", w: 12 },
      { h: "Finish", key: "finish", eg: "Polished", w: 12 },
      { h: "Grade", key: "grade", kind: "list", opts: GRADES, eg: "A", w: 10 },
      { h: "Slabs", key: "pieces", kind: "num", eg: "42", w: 8 },
      { h: "Slab length", key: "l", kind: "num", eg: "270", w: 11, note: "Size of one slab, when the slabs of the lot are alike." },
      { h: "Slab width", key: "w", kind: "num", eg: "160", w: 11 },
      { h: "Size in", key: "unit", kind: "list", opts: UNITS, eg: "cm", w: 9, note: "cm, inch or feet. Empty means cm." },
      { h: "Total sq ft", key: "sqft", kind: "num", eg: "1850", w: 11, note: "Can be left empty when slabs, slab length and slab width are filled." },
      { h: "Sq ft in stock", key: "available", kind: "num", eg: "1850", w: 12, note: "Leave empty if the whole lot is in stock." },
      { h: "Total cost ₹", key: "cost", kind: "num", eg: "185000", w: 13 },
      { h: "Selling rate ₹/sq ft", key: "listRate", kind: "num", eg: "160", w: 16 },
      { h: "Where", key: "site", kind: "list", opts: [["Depot", "depot"], ["Unit", "unit"], ["Mine", "mine"]], eg: "Depot", w: 10 },
      { h: "Rack / location", key: "location", eg: "A-frame 3", w: 14 },
      { h: "In stock since", key: "date", kind: "date", eg: "25/11/2026", w: 13 },
      { h: "From block no", key: "blockNo", eg: "MK-101", w: 13 },
      { h: "Bought from", key: "supplier", eg: "", w: 20, note: "Only for slabs bought ready-made." },
      { h: "Notes", key: "note", eg: "", w: 22 },
    ],
  },
  {
    name: "Sales", about: "Invoices. One row per item; an invoice with three lots has three rows with the same invoice no.",
    cols: [
      { h: "Invoice no", key: "invoiceNo", req: true, eg: "INV/26-27/015", w: 16 },
      { h: "Date", key: "date", kind: "date", req: true, eg: "20/11/2026", w: 12 },
      { h: "Customer", key: "customer", req: true, eg: "Shree Shyam Marbles", w: 24, note: "Same name as in Masters. New names are added as customers." },
      { h: "Lot no or block no", key: "item", req: true, eg: "L-2026-041", w: 18 },
      { h: "Quantity", key: "qty", kind: "num", req: true, eg: "450", w: 10, note: "Sq ft for slabs, tonnes for blocks." },
      { h: "Rate ₹", key: "rate", kind: "num", req: true, eg: "165", w: 10 },
      { h: "GST %", key: "gstRate", kind: "num", eg: "18", w: 8 },
      { h: "HSN", key: "hsn", eg: "6802", w: 8 },
      { h: "Freight ₹", key: "freight", kind: "num", eg: "0", w: 10 },
      { h: "Vehicle no", key: "vehicleNo", eg: "RJ01GB5678", w: 14 },
      { h: "Paid", key: "paid", kind: "list", opts: YESNO, eg: "No", w: 8 },
      { h: "Paid on", key: "paidOn", kind: "date", eg: "", w: 12 },
      { h: "Notes", key: "notes", eg: "", w: 22 },
    ],
  },
  {
    name: "Stores", about: "Consumables and spares: epoxy, resin, blades, diesel. Enter what is in stock today.",
    cols: [
      { h: "Item name", key: "name", req: true, eg: "Epoxy resin (Tenax)", w: 24 },
      { h: "Category", key: "cat", kind: "list", opts: STORE_OPTS, eg: "Epoxy and hardener", w: 22 },
      { h: "Unit", key: "unit", eg: "kg", w: 8 },
      { h: "In stock now", key: "stock", kind: "num", eg: "120", w: 12 },
      { h: "Reorder level", key: "minQty", kind: "num", eg: "40", w: 12 },
      { h: "Rate ₹ per unit", key: "rate", kind: "num", eg: "450", w: 13 },
      { h: "Location", key: "location", eg: "Store room", w: 14 },
      { h: "Usual vendor", key: "vendor", eg: "Kishangarh Chemicals", w: 20 },
      { h: "Notes", key: "notes", eg: "", w: 22 },
    ],
  },
  {
    name: "Labour", about: "Workers on your rolls.",
    cols: [
      { h: "Name", key: "name", req: true, eg: "Mohan Lal", w: 20 },
      { h: "Mobile", key: "phone", eg: "9876543210", w: 14 },
      { h: "Work", key: "trade", eg: "Gang saw operator", w: 20 },
      { h: "Site", key: "site", eg: "Unit", w: 12 },
      { h: "Wage type", key: "wageType", kind: "list", opts: [["Per day", "day"], ["Per month", "month"]], eg: "Per day", w: 12 },
      { h: "Wage ₹", key: "rate", kind: "num", eg: "600", w: 10 },
      { h: "Joined on", key: "joinedOn", kind: "date", eg: "01/04/2024", w: 12 },
      { h: "Working", key: "active", kind: "list", opts: YESNO, eg: "Yes", w: 9 },
    ],
  },
  {
    name: "Quarry costs", about: "Running costs of your own quarry: diesel, wire, machine hire, labour.",
    cols: [
      { h: "Date", key: "date", kind: "date", req: true, eg: "24/11/2026", w: 12 },
      { h: "Mine", key: "mine", req: true, eg: "Makrana", w: 16 },
      { h: "Category", key: "cat", kind: "list", opts: MINE_CATS, eg: "Diesel", w: 14 },
      { h: "Machine", key: "machine", eg: "Excavator", w: 14 },
      { h: "Qty", key: "qty", kind: "num", eg: "200", w: 8 },
      { h: "Unit", key: "unit", eg: "L", w: 7 },
      { h: "Rate ₹", key: "rate", kind: "num", eg: "94", w: 9 },
      { h: "Amount ₹", key: "amount", kind: "num", req: true, eg: "18800", w: 11 },
      { h: "Vendor", key: "vendor", eg: "HP Pump Makrana", w: 18 },
      { h: "Bill no", key: "billNo", eg: "", w: 12 },
      { h: "Note", key: "note", eg: "", w: 20 },
    ],
  },
];

const EG = "e.g. ";
const HEAD = "FF1C1917";

/** One master screen (Customers, Qualities…): the columns its template keeps, its sheet name and an example. */
const MASTER_ONE: Record<PartyKind, { name: string; keys: string[] | null; eg: string }> = {
  customer: { name: "Customers", keys: null, eg: "Shree Shyam Marbles" },
  supplier: { name: "Suppliers", keys: null, eg: "Rajasthan Minerals" },
  vendor: { name: "Vendors", keys: null, eg: "HP Pump Makrana" },
  transporter: { name: "Transporters", keys: null, eg: "Marudhar Roadlines" },
  jobworker: { name: "Job workers", keys: null, eg: "Sharma Cutting Works" },
  factory: { name: "Factories", keys: null, eg: "Balaji Marble Factory" },
  quality: { name: "Qualities", keys: ["company", "stoneType", "notes"], eg: "Makrana Albeta" },
  godown: { name: "Godowns", keys: ["company", "billing", "city", "notes"], eg: "Main yard" },
  mine: { name: "Mines", keys: ["company", "leaseNo", "city", "notes"], eg: "Morwad quarry" },
};
const PARTY_ONLY = ["stoneType", "leaseNo"]; // columns that belong to one kind of master only
const ONE_EG: Record<string, string> = { stoneType: "Marble", leaseNo: "ML 41/2009" };

/** The Masters sheet cut down to one kind of master: no Type column, only the columns that kind uses. */
function masterSheet(kind: PartyKind): SheetDef {
  const one = MASTER_ONE[kind];
  const cols = SHEETS[0].cols
    .filter((c) => c.key !== "kind" && (one.keys ? one.keys.includes(c.key) : !PARTY_ONLY.includes(c.key)))
    .map((c) => (c.key === "company" ? { ...c, eg: one.eg } : ONE_EG[c.key] ? { ...c, eg: ONE_EG[c.key] } : c));
  return { name: one.name, about: `Your ${one.name.toLowerCase()}, one row each.`, cols };
}

/** Inventory → Blocks and Inventory → Slabs have a template of their own: the same sheet, most used columns first. */
export type StockKind = "blocks" | "slabs";
export type Only = PartyKind | StockKind;
const STOCK: Record<StockKind, { sheet: string; title: string; first: string[]; money: string[] }> = {
  blocks: { sheet: "Blocks", title: "Blocks", first: ["no", "variety", "l", "w", "h", "unit", "tonnes", "grade", "godown", "factory", "date", "supplier", "invoiceNo", "rate", "rateBasis"], money: ["rate", "rateBasis", "royalty", "freight"] },
  slabs: { sheet: "Slab stock", title: "Slabs", first: ["lotNo", "variety", "thicknessMm", "finish", "grade", "pieces", "l", "w", "unit", "sqft", "listRate", "cost", "site", "location", "date", "blockNo"], money: ["cost"] },
};
const isStock = (k?: Only): k is StockKind => k === "blocks" || k === "slabs";

/** The columns of the Blocks or Slabs template. Someone who may not see costs gets none of the cost columns. */
export function stockSheet(kind: StockKind, costs = true): SheetDef {
  const { sheet, first, money } = STOCK[kind];
  const def = SHEETS.find((x) => x.name === sheet)!;
  const at = (k: string) => { const i = first.indexOf(k); return i < 0 ? first.length : i; };
  return { ...def, cols: def.cols.filter((c) => costs || !money.includes(c.key)).sort((a, b) => at(a.key) - at(b.key)) };
}

/** Builds the empty template workbook: every sheet, or just one (one kind of master, blocks, or slabs). */
export async function buildTemplate(company: string, only?: Only, costs = true): Promise<Blob> {
  const sheets = isStock(only) ? [stockSheet(only, costs)] : only ? [masterSheet(only)] : SHEETS;
  const { Workbook } = (await import("exceljs")).default ?? (await import("exceljs"));
  const wb: ExcelJS.Workbook = new Workbook();
  wb.creator = "Sankhya OS";
  const intro = wb.addWorksheet("Read me", { properties: { tabColor: { argb: HEAD } } });
  intro.getColumn(1).width = 26;
  intro.getColumn(2).width = 90;
  const lines: [string, string][] = [
    ["Sankhya OS data template", company ? `For ${company}` : ""],
    ["", ""],
    ["How to use", "1. Fill in the sheets you need. Leave the others empty; you can skip any sheet."],
    ["", "2. Start on row 3. Row 2 is an example in grey and is never imported."],
    ["", "3. Columns marked * are needed. Use the drop-down lists where a column has one."],
    ["", "4. Dates as dd/mm/yyyy. Amounts as plain numbers, no ₹ sign needed."],
    ["", isStock(only) ? `5. In Sankhya OS open Inventory → ${STOCK[only].title} → Import from Excel → Upload filled file.` : only ? `5. In Sankhya OS open Masters → ${MASTER_ONE[only].name} → Import from Excel.` : "5. In Sankhya OS open Settings → Your data (or the Dashboard banner) → Upload filled template."],
    ["", "6. You see a preview of what will be added or updated before anything is saved."],
    ["", "Uploading the same file again updates the same records; it does not create copies."],
    ["", ""],
    ["Sheets", ""],
    ...sheets.map((s) => [s.name, s.about] as [string, string]),
  ];
  lines.forEach(([a, b], i) => {
    const r = intro.getRow(i + 1);
    r.getCell(1).value = a;
    r.getCell(2).value = b;
    if (i === 0) r.font = { bold: true, size: 15 };
    else r.getCell(1).font = { bold: true };
  });

  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name, { views: [{ state: "frozen", ySplit: 2 }] });
    ws.columns = s.cols.map((c) => ({ width: c.w ?? 14 }));
    const head = ws.getRow(1);
    const eg = ws.getRow(2);
    s.cols.forEach((c, i) => {
      const h = head.getCell(i + 1);
      h.value = c.req ? `${c.h} *` : c.h;
      h.font = { bold: true, color: { argb: "FFFFFFFF" } };
      h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD } };
      h.alignment = { vertical: "middle", wrapText: true };
      if (c.note) h.note = c.note;
      const e = eg.getCell(i + 1);
      e.value = c.eg ? `${EG}${c.eg}` : "";
      e.font = { italic: true, color: { argb: "FF9CA3AF" } };
      if (c.opts) {
        const list = c.opts.map((o) => o[0]).join(",");
        // Excel limits inline lists to 255 characters; longer ones (states) are left as free text.
        if (list.length < 250) {
          for (let r = 3; r <= 1000; r++) ws.getCell(r, i + 1).dataValidation = { type: "list", allowBlank: true, formulae: [`"${list}"`], showErrorMessage: false };
        }
      }
      if (c.kind === "date") ws.getColumn(i + 1).numFmt = "dd/mm/yyyy";
    });
    head.height = 30;
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

// ─── Reading a filled template ──────────────────────────────────────────────

type Row = Record<string, string | number | null> & { _row: number };
export type Issue = { sheet: string; row: number; text: string };
export type SheetResult = { name: string; added: number; updated: number; skipped: number };
export type ImportPlan = { sheets: SheetResult[]; issues: Issue[]; apply: (d: StoneDB, firmId?: string) => void; total: number };

const norm = (s: string) => s.toLowerCase().replace(/\*/g, "").replace(/[^a-z0-9₹%/]+/g, " ").trim();

function cellValue(v: ExcelJS.CellValue): string | number | Date | null {
  if (v == null) return null;
  if (v instanceof Date || typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "object") {
    if ("result" in v) return cellValue((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
    if ("richText" in v) return (v as ExcelJS.CellRichTextValue).richText.map((t) => t.text).join("");
    if ("text" in v) return String((v as ExcelJS.CellHyperlinkValue).text);
  }
  return String(v);
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function toDate(v: string | number | Date | null): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return iso(new Date(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  if (typeof v === "number") { const d = new Date(Math.round((v - 25569) * 864e5)); return iso(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }
  const s = v.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s); // Indian order: day / month / year
  if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : iso(d);
}

function toNum(v: string | number | Date | null): number | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") return v;
  if (v instanceof Date) return null;
  let t = v.trim().replace(/^(rs\.?|inr|₹)\s*/i, "").replace(/\s/g, "");
  if (/^-?\d+,\d{1,2}$/.test(t)) t = t.replace(",", "."); // 15,5 written with a decimal comma
  const n = Number(t.replace(/,/g, ""));
  return isNaN(n) ? null : n;
}

const colFor = (def: SheetDef, heading: string) => { const h = norm(heading); return h ? def.cols.find((c) => [c.h, ...(c.also ?? [])].some((x) => norm(x) === h)) : undefined; };

/** One row of cells as typed or read from Excel → a row of values; null when it is empty, an example or not complete. */
function readRow(def: SheetDef, cells: [ColDef, string | number | Date | null][], n: number, issues: Issue[]): Row | null {
  const out: Row = { _row: n };
  let any = false;
  for (const [c, raw] of cells) {
    if (typeof raw === "string" && raw.trim().startsWith(EG.trim())) continue;
    if (raw == null || (typeof raw === "string" && !raw.trim())) { out[c.key] = null; continue; }
    any = true;
    if (c.kind === "num") {
      const v = toNum(raw);
      if (v == null) issues.push({ sheet: def.name, row: n, text: `${c.h}: "${String(raw)}" is not a number` });
      out[c.key] = v;
    } else if (c.kind === "date") {
      const v = toDate(raw);
      if (v == null) issues.push({ sheet: def.name, row: n, text: `${c.h}: "${String(raw)}" is not a date` });
      out[c.key] = v;
    } else if (c.kind === "list" && c.opts) {
      const s = String(raw instanceof Date ? iso(raw) : raw).trim().toLowerCase();
      const hit = c.opts.find(([l, v]) => l.toLowerCase() === s || v.toLowerCase() === s) ?? c.opts.find(([l]) => l.toLowerCase().startsWith(s));
      if (!hit) issues.push({ sheet: def.name, row: n, text: `${c.h}: "${String(raw)}" is not one of ${c.opts.slice(0, 6).map((o) => o[0]).join(", ")}${c.opts.length > 6 ? "…" : ""}` });
      out[c.key] = hit ? hit[1] : null;
    } else {
      out[c.key] = String(raw instanceof Date ? iso(raw) : raw).trim();
    }
  }
  if (!any) return null;
  const miss = def.cols.filter((c) => c.req && (out[c.key] == null || out[c.key] === ""));
  if (miss.length) { issues.push({ sheet: def.name, row: n, text: `Missing ${miss.map((c) => c.h).join(", ")}; row skipped` }); return null; }
  return out;
}

function readSheet(ws: ExcelJS.Worksheet, def: SheetDef, issues: Issue[]): Row[] {
  const map = new Map<number, ColDef>();
  ws.getRow(1).eachCell((cell, col) => { const c = colFor(def, String(cellValue(cell.value) ?? "")); if (c) map.set(col, c); });
  const rows: Row[] = [];
  ws.eachRow((r, n) => {
    if (n === 1) return;
    const row = readRow(def, [...map].map(([col, c]) => [c, cellValue(r.getCell(col).value)]), n, issues);
    if (row) rows.push(row);
  });
  return rows;
}

/**
 * Text copied from Excel (tab between cells, a line per row), laid over the table from one cell. When the first line is
 * the headings, each column goes where its heading says and that line is left out. Returns cells as [row, column, text].
 */
export function placePaste(def: SheetDef, text: string, row: number, col: number): [number, number, string][] {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n").map((l) => l.split("\t").map((x) => x.trim().replace(/^"([\s\S]*)"$/, "$1").replace(/""/g, '"')));
  const heads = lines[0].map((h) => { const c = colFor(def, h); return c ? def.cols.indexOf(c) : -1; });
  const titled = heads.filter((i) => i >= 0).length >= 2;
  return (titled ? lines.slice(1) : lines).filter((l) => !l.some((x) => x.startsWith(EG.trim()))).flatMap((l, i) => l.flatMap((v, j): [number, number, string][] => {
    const at = titled ? heads[j] ?? -1 : col + j;
    return at >= 0 && at < def.cols.length ? [[row + i, at, v]] : [];
  }));
}

const S = (r: Row, k: string) => (r[k] == null ? "" : String(r[k]));
const N = (r: Row, k: string) => (typeof r[k] === "number" ? (r[k] as number) : 0);
const has = (r: Row, k: string) => r[k] != null && r[k] !== "";
const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const today = () => iso(new Date());

function blankParty(kind: PartyKind, company: string): Party {
  return { id: uid(), kind, name: "", company, gstin: "", pan: "", phone: "", whatsapp: "", email: "", billing: "", city: "", state: "08", pincode: "", shipping: "", contact: "", creditDays: 0, creditLimit: 0, bank: "", notes: "", createdAt: new Date().toISOString() };
}

function blankBlock(no: string): Block {
  return {
    id: uid(), no, variety: "", stoneType: "marble", source: "purchase", supplierId: "", mine: "", leaseNo: "", date: today(), l: 0, w: 0, h: 0, tonnes: 0, billedTonnes: 0, weighSlip: "",
    rate: 0, rateBasis: "tonne", royalty: 0, dmft: 0, eRawanna: "", ewayBill: "", invoiceNo: "", vehicleNo: "", driver: "", driverPhone: "", transporterId: "", freight: 0, loading: 0,
    otherCost: 0, importCost: 0, shipmentId: "", grade: "A", defects: "", photos: [], status: "godown", receivedOn: today(), damageAlloc: 0, notes: "",
  };
}

function blankLot(lotNo: string): SlabLot {
  return { id: uid(), lotNo, blockId: "", shipmentId: "", variety: "", stoneType: "marble", thicknessMm: 18, finish: "Polished", grade: "A", pieces: 0, sqft: 0, available: 0, cost: 0, listRate: 0, site: "depot", location: "", createdAt: new Date().toISOString() };
}

/**
 * Opens a workbook. Some programs save notes, pictures and tables with links exceljs cannot follow; only the cells
 * matter here, so when a file will not open it is tried again with those parts taken out.
 */
async function openBook(buf: ArrayBuffer): Promise<ExcelJS.Workbook> {
  const mod = await import("exceljs");
  const { Workbook } = mod.default ?? mod;
  const wb: ExcelJS.Workbook = new Workbook();
  try { await wb.xlsx.load(buf); return wb; } catch { /* try without the extras */ }
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import("fflate");
  const parts = unzipSync(new Uint8Array(buf));
  for (const name of Object.keys(parts)) {
    if (/^xl\/(worksheets\/_rels|drawings|comments|tables|media|charts)|^xl\/comments/i.test(name)) delete parts[name];
    else if (/^xl\/worksheets\/[^/]+\.xml$/i.test(name)) parts[name] = strToU8(strFromU8(parts[name]).replace(/<(legacyDrawing|legacyDrawingHF|drawing|picture)\b[^>]*\/>|<(tableParts|hyperlinks)\b[\s\S]*?<\/\2>/g, ""));
  }
  const plain: ExcelJS.Workbook = new Workbook();
  await plain.xlsx.load(zipSync(parts).buffer as ArrayBuffer);
  return plain;
}

/** Reads a filled template and works out what it would add or change, without changing anything yet. */
export async function planImport(file: File, current: StoneDB, only?: Only, o: ImportOpts = {}): Promise<ImportPlan> {
  const wb = await openBook(await file.arrayBuffer());
  const issues: Issue[] = [];
  const data: Record<string, Row[]> = {};
  if (isStock(only)) {
    const def = stockSheet(only, o.costs ?? true);
    const ws = wb.worksheets.find((w) => norm(w.name) === norm(def.name)) ?? wb.worksheets.find((w) => norm(w.name) !== "read me");
    return plan({ [def.name]: ws ? readSheet(ws, def, issues) : [] }, issues, current, only, o);
  }
  for (const def of SHEETS) {
    if (only && def.name !== "Masters") { data[def.name] = []; continue; }
    if (only) {
      // From one master screen: its own template (no Type column), or the Masters sheet of the full template.
      const ws = wb.worksheets.find((w) => norm(w.name) === norm(MASTER_ONE[only].name)) ?? wb.worksheets.find((w) => norm(w.name) === "masters") ?? wb.worksheets.find((w) => norm(w.name) !== "read me");
      const loose: SheetDef = { ...def, cols: def.cols.map((c) => (c.key === "kind" ? { ...c, req: false } : c)) };
      data[def.name] = ws ? readSheet(ws, loose, issues).map((r) => (has(r, "kind") ? r : { ...r, kind: only })) : [];
      continue;
    }
    const ws = wb.worksheets.find((w) => norm(w.name) === norm(def.name));
    data[def.name] = ws ? readSheet(ws, def, issues) : [];
  }
  return plan(data, issues, current, only, o);
}

export type ImportOpts = {
  /** May see costs: without it, cost columns are not read. */ costs?: boolean;
  /** May add to Masters: without it, a supplier or factory that is not there is left out. */ masters?: boolean;
};

/** The same for rows typed or pasted into the table on the screen: cells in the order of stockSheet's columns. */
export function planRows(rows: string[][], current: StoneDB, only: StockKind, o: ImportOpts = {}): ImportPlan {
  const def = stockSheet(only, o.costs ?? true), issues: Issue[] = [];
  const read = rows.flatMap((r, i) => readRow(def, def.cols.map((c, j) => [c, r[j] ?? ""]), i + 1, issues) ?? []);
  return plan({ [def.name]: read }, issues, current, only, o);
}

/** Where a firm stands in the flow (0 mine, 1 unit, 2 distribution), to fill what a row leaves open. */
function stageOf(d: StoneDB, firmId?: string): FirmStage {
  const f = firmsOf(d.settings).find((x) => x.id === firmId) ?? (firmsOf(d.settings).length === 1 ? firmsOf(d.settings)[0] : undefined);
  if (f) return firmStage(f);
  const m = d.settings.modules;
  return m?.depot || m?.trading ? 2 : m?.processing ? 1 : m?.quarry ? 0 : 2;
}

/** A block already cut, sold or out for job work: what it measures and where it is no longer come from a file. */
const blockMoved = (d: StoneDB, b: Block) => !!b.jw || d.lots.some((l) => l.blockId === b.id) || d.sales.some((x) => x.lines.some((l) => l.blockId === b.id));
/** A lot with slabs sold, reserved, broken or missing: its count and sq ft are kept. */
const lotMoved = (d: StoneDB, l: SlabLot) => !!l.reserves?.length || !!l.slabs?.some((x) => x.status !== "stock") || d.sales.some((x) => x.lines.some((y) => y.lotId === l.id));
const few = (xs: string[]) => `${xs.slice(0, 8).join(", ")}${xs.length > 8 ? ` and ${xs.length - 8} more` : ""}`;

function plan(given: Record<string, Row[]>, issues: Issue[], current: StoneDB, only: Only | undefined, o: ImportOpts): ImportPlan {
  const masters = o.masters ?? true;
  const data: Record<string, Row[]> = { ...Object.fromEntries(SHEETS.map((x) => [x.name, [] as Row[]])), ...given };
  // Sizes in inch or feet become cm, as everywhere in Sankhya OS.
  for (const r of [...data.Blocks, ...data["Slab stock"]]) { const f = TO_CM[S(r, "unit")] ?? 1; for (const k of ["l", "w", "h"]) if (has(r, k)) r[k] = Math.round(N(r, k) * f * 1000) / 1000; }
  const skip = (sheet: string, r: Row, text: string) => { issues.push({ sheet, row: r._row, text: `${text}; row skipped` }); return false; };
  if (only === "blocks") data.Blocks = data.Blocks.filter((r) => (N(r, "l") > 0 && N(r, "w") > 0 && N(r, "h") > 0) || N(r, "tonnes") > 0 || skip("Blocks", r, "Enter length, width and height, or the weight"));
  data["Slab stock"] = data["Slab stock"].filter((r) => {
    if (!has(r, "sqft") && N(r, "pieces") > 0 && N(r, "l") > 0 && N(r, "w") > 0) r.sqft = r2(slabArea(N(r, "l"), N(r, "w")) * N(r, "pieces"));
    return has(r, "sqft") || skip("Slab stock", r, "Enter the total sq ft, or slabs with slab length and width");
  });
  for (const [sheet, k, what] of [["Blocks", "no", "Block"], ["Slab stock", "lotNo", "Lot"]] as const) {
    const seen = new Set<string>(), twice = new Set<string>();
    for (const r of data[sheet]) { const n = key(S(r, k)); if (seen.has(n)) twice.add(S(r, k)); seen.add(n); }
    if (twice.size) issues.push({ sheet, row: 0, text: `${what} ${few([...twice])}: entered more than once; the last row counts` });
  }
  const movedBlocks = data.Blocks.filter((r) => current.blocks.some((b) => key(b.no) === key(S(r, "no")) && blockMoved(current, b)));
  if (movedBlocks.length) issues.push({ sheet: "Blocks", row: 0, text: `${few(movedBlocks.map((r) => S(r, "no")))}: already cut, sold or at a job worker, so size, weight and place stay as they are` });
  const movedLots = data["Slab stock"].filter((r) => current.lots.some((l) => key(l.lotNo) === key(S(r, "lotNo")) && lotMoved(current, l)));
  if (movedLots.length) issues.push({ sheet: "Slab stock", row: 0, text: `${few(movedLots.map((r) => S(r, "lotNo")))}: slabs already sold, reserved or broken, so the count and sq ft stay as they are` });
  if (isStock(only)) {
    const nos = new Set(current.blocks.map((b) => key(b.no)));
    for (const r of data["Slab stock"]) if (has(r, "blockNo") && !nos.has(key(S(r, "blockNo")))) issues.push({ sheet: "Slab stock", row: r._row, text: `Block ${S(r, "blockNo")} is not in your register; the lot is added without it` });
    if (!masters) {
      const known = (kind: PartyKind, n: string) => current.parties.some((p) => p.kind === kind && key(p.company || p.name) === key(n));
      const lost = new Set([...data.Blocks, ...data["Slab stock"]].flatMap((r) => [...(has(r, "supplier") && !known("supplier", S(r, "supplier")) ? [S(r, "supplier")] : []), ...(has(r, "factory") && !known("factory", S(r, "factory")) ? [S(r, "factory")] : [])]));
      if (lost.size) issues.push({ sheet: STOCK[only].sheet, row: 0, text: `${few([...lost])}: not in Masters, and you cannot add to Masters. Ask someone who can, or the name is left out` });
    }
  }
  if (!Object.values(data).some((r) => r.length) && !issues.length) {
    issues.push({ sheet: "File", row: 0, text: only && isStock(only) ? "No rows found. Fill the table here, or the template from row 3." : "No rows found. Fill the sheets from row 3 of the Sankhya OS template." });
  }

  // Work out added / updated counts against the current data (the same matching apply() uses).
  const sheets: SheetResult[] = [];
  const count = (name: string, rows: Row[], exists: (r: Row) => boolean, group?: (r: Row) => string) => {
    let added = 0, updated = 0;
    const seen = new Set<string>();
    for (const r of rows) {
      const g = group ? group(r) : String(r._row);
      if (seen.has(g)) continue;
      seen.add(g);
      if (exists(r)) updated++; else added++;
    }
    if (rows.length) sheets.push({ name, added, updated, skipped: issues.filter((i) => i.sheet === name && /skipped/.test(i.text)).length });
  };
  const partyKey = (kind: string, name: string) => `${kind}|${key(name)}`;
  const partyIdx = new Set(current.parties.map((p) => partyKey(p.kind, p.company || p.name)));
  count("Masters", data.Masters, (r) => partyIdx.has(partyKey(S(r, "kind"), S(r, "company"))), (r) => partyKey(S(r, "kind"), S(r, "company")));
  count("Blocks", data.Blocks, (r) => current.blocks.some((b) => key(b.no) === key(S(r, "no"))), (r) => key(S(r, "no")));
  count("Slab stock", data["Slab stock"], (r) => current.lots.some((l) => key(l.lotNo) === key(S(r, "lotNo"))), (r) => key(S(r, "lotNo")));
  count("Sales", data.Sales, (r) => current.sales.some((s) => key(s.invoiceNo) === key(S(r, "invoiceNo"))), (r) => key(S(r, "invoiceNo")));
  count("Stores", data.Stores, (r) => (current.stores?.items ?? []).some((i) => key(i.name) === key(S(r, "name"))), (r) => key(S(r, "name")));
  count("Labour", data.Labour, (r) => (current.labour ?? []).some((w) => key(w.name) === key(S(r, "name")) && (!has(r, "phone") || w.phone === S(r, "phone"))));
  count("Quarry costs", data["Quarry costs"], (r) => current.mineCosts.some((x) => x.date === S(r, "date") && key(x.mine) === key(S(r, "mine")) && x.cat === (S(r, "cat") || "other") && x.amount === N(r, "amount") && (x.billNo ?? "") === S(r, "billNo")));

  // Sales lines must point at a lot or block that exists now or comes in this file.
  const lotNos = new Set([...current.lots.map((l) => key(l.lotNo)), ...data["Slab stock"].map((r) => key(S(r, "lotNo")))]);
  const blockNos = new Set([...current.blocks.map((b) => key(b.no)), ...data.Blocks.map((r) => key(S(r, "no")))]);
  for (const r of data.Sales) {
    const it = key(S(r, "item"));
    if (!lotNos.has(it) && !blockNos.has(it)) issues.push({ sheet: "Sales", row: r._row, text: `"${S(r, "item")}" is not a lot or block no. in your stock or this file; the line is kept without stock link` });
  }

  const apply = (d: StoneDB, firmId?: string) => {
    const stage = stageOf(d, firmId), density = d.settings.density || 2.7;
    const withFirm = <T extends { firmId?: string }>(x: T) => { if (firmId && !x.firmId) x.firmId = firmId; return x; };
    // Masters first: other sheets refer to them by name.
    const findParty = (kinds: PartyKind[], name: string) => d.parties.find((p) => kinds.includes(p.kind) && (key(p.company) === key(name) || (!p.company && key(p.name) === key(name))));
    const ensureParty = (kind: PartyKind, name: string): string => {
      if (!name.trim()) return "";
      const hit = findParty([kind], name);
      if (hit) return hit.id;
      if (!masters) return "";
      const p = blankParty(kind, name.trim());
      d.parties.push(p);
      return p.id;
    };
    for (const r of data.Masters) {
      const kind = S(r, "kind") as PartyKind;
      let p = findParty([kind], S(r, "company"));
      if (!p) { p = blankParty(kind, S(r, "company")); d.parties.push(p); }
      for (const k of ["name", "phone", "whatsapp", "email", "gstin", "pan", "billing", "city", "state", "pincode", "notes"] as const) if (has(r, k)) (p as unknown as Record<string, string>)[k] = k === "gstin" || k === "pan" ? S(r, k).toUpperCase() : S(r, k);
      if (has(r, "creditDays")) p.creditDays = N(r, "creditDays");
      if (has(r, "creditLimit")) p.creditLimit = N(r, "creditLimit");
      if (kind === "quality" && has(r, "stoneType")) p.stoneType = S(r, "stoneType") as StoneType;
      if (kind === "mine" && has(r, "leaseNo")) p.leaseNo = S(r, "leaseNo");
      if (kind === "quality" && !p.stoneType) p.stoneType = "marble";
    }

    for (const r of data.Blocks) {
      let b = d.blocks.find((x) => key(x.no) === key(S(r, "no")));
      const isNew = !b;
      if (!b) { b = withFirm(blankBlock(S(r, "no").toUpperCase())); d.blocks.push(b); }
      const moved = !isNew && blockMoved(d, b);
      b.variety = S(r, "variety");
      if (has(r, "aliases")) b.aliases = cleanAliases(S(r, "aliases").split(","), b.variety);
      if (has(r, "stoneType")) b.stoneType = S(r, "stoneType") as StoneType;
      else if (isNew) b.stoneType = d.parties.find((p) => p.kind === "quality" && key(p.company) === key(b!.variety))?.stoneType ?? b.stoneType;
      if (has(r, "source")) b.source = S(r, "source") as Block["source"];
      else if (isNew && only === "blocks" && stage === 0) b.source = "own_mine";
      if (has(r, "supplier")) b.supplierId = ensureParty(b.source === "own_mine" ? "mine" : "supplier", S(r, "supplier"));
      if (has(r, "mine")) b.mine = S(r, "mine");
      if (has(r, "date")) { b.date = S(r, "date"); b.receivedOn = S(r, "date"); }
      if (!moved) for (const k of ["l", "w", "h"] as const) if (has(r, k)) b[k] = N(r, k);
      for (const k of ["rate", "royalty", "freight"] as const) if (has(r, k)) b[k] = N(r, k);
      if (has(r, "tonnes") && !moved) { b.tonnes = N(r, "tonnes"); if (!b.billedTonnes && (b.supplierId || b.source !== "purchase")) b.billedTonnes = b.tonnes; }
      // Not weighed: the weight comes from the size until it is.
      if (!b.tonnes && !moved && cbm(b) && (isNew || !b.billedTonnes || (b.direct && !b.supplierId))) b.billedTonnes = r2(cbm(b) * density);
      if (has(r, "rateBasis")) b.rateBasis = S(r, "rateBasis") as Block["rateBasis"];
      if (has(r, "grade")) b.grade = S(r, "grade") as Grade;
      if (has(r, "status") && !moved) b.status = S(r, "status") as BlockStatus;
      else if (isNew && b.source === "own_mine") b.status = "at_mine";
      if (has(r, "godown") && !moved) { b.godown = S(r, "godown"); ensureParty("godown", S(r, "godown")); }
      else if (isNew && only === "blocks" && b.status === "godown") b.godown = godowns(d)[0] ?? "";
      if (has(r, "factory") && !moved) { const id = ensureParty("factory", S(r, "factory")); if (id) placeAt(b, { factory: factoryNamed(d, S(r, "factory"))?.company ?? S(r, "factory"), factoryId: id }); }
      for (const k of ["invoiceNo", "vehicleNo", "notes"] as const) if (has(r, k)) b[k] = S(r, k);
      if (b.status === "at_mine") b.receivedOn = "";
      // No supplier on the row: stock put in directly, with no bill to ask for and nothing owed.
      if (isNew && b.source === "purchase" && !b.supplierId) b.direct = true;
    }

    for (const r of data["Slab stock"]) {
      let l = d.lots.find((x) => key(x.lotNo) === key(S(r, "lotNo")));
      const isNew = !l;
      if (!l) { l = withFirm(blankLot(S(r, "lotNo").toUpperCase())); d.lots.push(l); }
      const moved = !isNew && lotMoved(d, l);
      l.variety = S(r, "variety");
      if (has(r, "aliases")) l.aliases = cleanAliases(S(r, "aliases").split(","), l.variety);
      if (has(r, "stoneType")) l.stoneType = S(r, "stoneType") as StoneType;
      else if (isNew) l.stoneType = d.parties.find((p) => p.kind === "quality" && key(p.company) === key(l!.variety))?.stoneType ?? l.stoneType;
      if (has(r, "thicknessMm")) l.thicknessMm = N(r, "thicknessMm");
      if (has(r, "finish")) l.finish = S(r, "finish");
      if (has(r, "grade")) l.grade = S(r, "grade") as Grade;
      if (has(r, "date")) l.createdAt = S(r, "date");
      if (has(r, "blockNo")) { const b = d.blocks.find((x) => key(x.no) === key(S(r, "blockNo"))); if (b) l.blockId = b.id; }
      const pieces = has(r, "pieces") ? N(r, "pieces") : l.pieces, sqft = N(r, "sqft"), available = has(r, "available") ? Math.min(N(r, "available"), sqft) : sqft;
      if (!moved && (isNew || pieces !== l.pieces || sqft !== l.sqft || available !== l.available)) {
        const tracked = !!l.slabs?.length;
        delete l.slabs;
        l.pieces = pieces; l.sqft = sqft; l.available = available;
        // From the Slabs page: a record for every slab, so they can be picked on an invoice.
        if ((only === "slabs" || tracked) && pieces > 0 && available > 0) {
          splitLot(l, l.lotNo);
          const good = l.slabs!, last = [...good].reverse().find((x) => x.status === "stock");
          if (last) last.sqft = r2(last.sqft + available - l.available);
          if (has(r, "l") && has(r, "w")) for (const x of good) { x.l = N(r, "l"); x.w = N(r, "w"); }
          syncLot(l);
        }
      }
      if (has(r, "cost")) l.cost = N(r, "cost");
      if (has(r, "listRate")) l.listRate = N(r, "listRate");
      if (has(r, "site")) l.site = S(r, "site") as SlabLot["site"];
      else if (isNew && only === "slabs" && stage === 1) l.site = "unit";
      if (has(r, "location")) l.location = S(r, "location");
      const sup = has(r, "supplier") ? ensureParty("supplier", S(r, "supplier")) : "";
      if (sup) { l.source = "purchase"; l.supplierId = sup; if (has(r, "cost") && !l.buyValue) l.buyValue = l.cost; }
      else if (!l.source) l.source = "own";
      if (has(r, "note")) l.note = S(r, "note");
    }

    const byInvoice = new Map<string, Row[]>();
    for (const r of data.Sales) { const k = key(S(r, "invoiceNo")); byInvoice.set(k, [...(byInvoice.get(k) ?? []), r]); }
    for (const rows of byInvoice.values()) {
      const f = rows[0];
      let s = d.sales.find((x) => key(x.invoiceNo) === key(S(f, "invoiceNo")));
      if (!s) { s = withFirm<Sale>({ id: uid(), invoiceNo: S(f, "invoiceNo"), date: S(f, "date"), customerId: "", lines: [], freight: 0, vehicleNo: "", ewayBill: "", gstRate: 18, hsn: "6802", paid: false, notes: "" }); d.sales.push(s); }
      s.date = S(f, "date");
      s.customerId = ensureParty("customer", S(f, "customer"));
      s.lines = rows.map((r): SaleLine => {
        const it = key(S(r, "item"));
        const lot = d.lots.find((x) => key(x.lotNo) === it);
        const blk = lot ? undefined : d.blocks.find((x) => key(x.no) === it);
        return blk ? { lotId: "", blockId: blk.id, sqft: N(r, "qty"), rate: N(r, "rate") } : { lotId: lot?.id ?? "", sqft: N(r, "qty"), rate: N(r, "rate") };
      });
      const firstWith = (k: string) => rows.find((r) => has(r, k));
      const g = firstWith("gstRate"); if (g) s.gstRate = N(g, "gstRate");
      const h = firstWith("hsn"); if (h) s.hsn = S(h, "hsn");
      s.freight = rows.reduce((a, r) => a + N(r, "freight"), 0);
      const v = firstWith("vehicleNo"); if (v) s.vehicleNo = S(v, "vehicleNo");
      const p = firstWith("paid"); if (p) s.paid = S(p, "paid") === "yes";
      const po = firstWith("paidOn"); if (po) { s.paidOn = S(po, "paidOn"); s.paid = true; }
      const nt = rows.map((r) => S(r, "notes")).filter(Boolean).join("; "); if (nt) s.notes = nt;
    }

    if (data.Stores.length) {
      d.stores ??= { items: [], moves: [] };
      const st = d.stores;
      for (const r of data.Stores) {
        let it = st.items.find((x) => key(x.name) === key(S(r, "name")));
        const cat = (S(r, "cat") || "other") as StoreItem["cat"];
        if (!it) { it = { id: uid(), name: S(r, "name"), cat, unit: STORE_CATS.find((c) => c.key === cat)?.unit ?? "pcs", minQty: 0, rate: 0, location: "", notes: "" }; st.items.push(it); }
        if (has(r, "cat")) it.cat = cat;
        if (has(r, "unit")) it.unit = S(r, "unit");
        if (has(r, "minQty")) it.minQty = N(r, "minQty");
        if (has(r, "rate")) it.rate = N(r, "rate");
        if (has(r, "location")) it.location = S(r, "location");
        if (has(r, "notes")) it.notes = S(r, "notes");
        if (has(r, "vendor")) it.vendorId = ensureParty("vendor", S(r, "vendor"));
        if (has(r, "stock")) {
          const now = st.moves.filter((m) => m.itemId === it!.id).reduce((a, m) => a + (m.kind === "out" ? -m.qty : m.qty), 0);
          const diff = N(r, "stock") - now;
          if (Math.abs(diff) > 1e-9) st.moves.push({ id: uid(), itemId: it.id, date: today(), kind: "adjust", qty: diff, rate: it.rate, note: "Stock as per Excel import" } satisfies StoreMove);
        }
      }
    }

    if (data.Labour.length) {
      d.labour ??= [];
      for (const r of data.Labour) {
        let w = d.labour.find((x) => key(x.name) === key(S(r, "name")) && (!has(r, "phone") || x.phone === S(r, "phone")));
        if (!w) { w = withFirm<Worker>({ id: uid(), name: S(r, "name"), phone: "", trade: "", site: "Unit", wageType: "day", rate: 0, joinedOn: today(), active: true, notes: "" }); d.labour.push(w); }
        for (const k of ["phone", "trade", "site", "joinedOn"] as const) if (has(r, k)) w[k] = S(r, k);
        if (has(r, "wageType")) w.wageType = S(r, "wageType") as Worker["wageType"];
        if (has(r, "rate")) w.rate = N(r, "rate");
        if (has(r, "active")) w.active = S(r, "active") === "yes";
      }
    }

    for (const r of data["Quarry costs"]) {
      const c = withFirm<MineCost>({ id: uid(), date: S(r, "date"), mine: S(r, "mine"), cat: (S(r, "cat") || "other") as MineCostCat, machine: S(r, "machine"), qty: N(r, "qty"), unit: S(r, "unit"), rate: N(r, "rate"), amount: N(r, "amount"), note: S(r, "note"), billNo: S(r, "billNo") || undefined });
      if (has(r, "vendor")) c.vendorId = ensureParty("vendor", S(r, "vendor"));
      const dup = d.mineCosts.some((x) => x.date === c.date && key(x.mine) === key(c.mine) && x.cat === c.cat && x.amount === c.amount && (x.billNo ?? "") === (c.billNo ?? ""));
      if (!dup) d.mineCosts.push(c);
      ensureParty("mine", c.mine);
    }
  };

  const total = sheets.reduce((a, s) => a + s.added + s.updated, 0);
  return { sheets, issues, apply, total };
}
