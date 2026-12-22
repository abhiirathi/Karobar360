import { ALL_MODULES, presetModules } from "./modules";
import { withFlow } from "./calc";
import type { Block, Firm, FirmKind, Modules, SlabLot, StoneDB, StoneSettings, Transfer } from "./types";

export const FIRM_KINDS: { key: FirmKind; label: string; hint: string; m: Partial<Modules> }[] = [
  { key: "mine", label: "Mine / quarry", hint: "Extracts blocks, rawanna, diesel and wire per tonne", m: { quarry: true, stores: true } },
  { key: "processing", label: "Manufacturing unit", hint: "Block yard, gang saws, slabs and lots", m: { buyBlocks: true, processing: true, stores: true } },
  { key: "jobwork", label: "Job work unit", hint: "Cuts customers' own blocks into slabs for a charge", m: { processing: true, jobwork: true, stores: true } },
  { key: "distribution", label: "Distribution / depot", hint: "Slab inventory, warehouse, sales and dealers", m: { trading: true, depot: true } },
  { key: "trade", label: "Import and export", hint: "Shipments, BLs, landed cost, exports", m: { imports: true, exports: true, trading: true, depot: true } },
  { key: "other", label: "Other", hint: "Pick the sections yourself", m: { depot: true } },
];
export const kindLabel = (k: FirmKind) => FIRM_KINDS.find((x) => x.key === k)?.label ?? k;
export const kindModules = (k: FirmKind) => presetModules(FIRM_KINDS.find((x) => x.key === k)?.m ?? {});

export const firmsOf = (s: StoneSettings | undefined): Firm[] => s?.firms ?? [];
/** The order stone moves in: mine, then processing, then distribution. Used wherever firms are listed. */
const FLOW: Record<FirmKind, number> = { mine: 0, processing: 1, jobwork: 1, distribution: 2, trade: 3, other: 4 };
export const orderedFirms = (s: StoneSettings | undefined): Firm[] => firmsOf(s).map((f, i) => ({ f, i })).sort((a, b) => (FLOW[a.f.kind] ?? 9) - (FLOW[b.f.kind] ?? 9) || a.i - b.i).map((x) => x.f);
export const multiFirm = (s: StoneSettings | undefined) => firmsOf(s).length > 1;
/**
 * Records made before firms were set up belong to the first firm. An own-quarry block still lying at the quarry
 * belongs to the group's mine, wherever it was saved from.
 */
export const firmOf = (x: { firmId?: string; source?: string; status?: string; cat?: string; mine?: string }, s: StoneSettings) =>
  x.firmId || (quarryRecord(x) ? firmsOf(s).find((f) => f.modules.quarry)?.id : undefined) || firmsOf(s)[0]?.id || "";
/** An own-quarry block still at the quarry, or a quarry cost entry. */
const quarryRecord = (x: { source?: string; status?: string; cat?: string; mine?: string }) =>
  (x.source === "own_mine" && x.status === "at_mine") || (x.cat !== undefined && x.mine !== undefined && x.source === undefined);

/** Where a block is counted: its own firm, but a processed block with the firm whose saw cut it. */
export function blockFirm(db: StoneDB, b: Block) {
  if (b.status === "processed") { const j = db.jobs.find((x) => x.blockId === b.id); if (j) return firmOf(j, db.settings); }
  return firmOf(b, db.settings);
}

/** The firm a block started in: where it was extracted or bought, before any transfer. */
export const originFirm = (b: Block, s: StoneSettings) => b.trail?.[0]?.from || firmOf(b, s);

/** The firm a new record should go to when it is made from the group view. */
export function defaultFirm(firms: Firm[], what: "quarry" | "blocks" | "slabs"): Firm | undefined {
  const m = (f: Firm) => f.modules;
  if (what === "quarry") return firms.find((f) => m(f).quarry) ?? firms[0];
  if (what === "blocks") return firms.find((f) => m(f).processing || m(f).buyBlocks) ?? firms.find((f) => !m(f).quarry) ?? firms[0];
  return firms.find((f) => m(f).depot || m(f).trading) ?? firms[0];
}

/** Firms that can take a block (a unit that cuts it) or a lot (a depot or a unit), other than where it is now. */
export function receivers(firms: Firm[], from: string, kind: "block" | "lot") {
  return firms.filter((f) => f.id !== from && (kind === "block"
    ? !!(f.modules.processing || f.modules.buyBlocks || f.modules.jobwork)
    : !!(f.modules.depot || f.modules.trading || f.modules.processing || f.modules.exports)));
}
export const firmName = (s: StoneSettings, id: string) => firmsOf(s).find((f) => f.id === id)?.name ?? "—";

const SCOPED = ["blocks", "lots", "sales", "mineCosts", "jobs", "shipments", "damages", "jobwork", "labour", "payments", "counts", "sawRuns", "quotes"] as const;

/** What one firm sees: its own records, and its own name, GSTIN and sections on every screen and invoice. */
export function scope(db: StoneDB, firmId: string | null): StoneDB {
  const firms = firmsOf(db.settings);
  if (firms.length < 2) return db;
  if (!firmId) {
    const keys = Object.keys(ALL_MODULES) as (keyof Modules)[];
    const m = presetModules({});
    for (const f of firms) for (const k of keys) m[k] = m[k] || !!f.modules[k];
    return { ...db, settings: { ...db.settings, modules: m }, tally: groupTally(db.tally) };
  }
  const f = firms.find((x) => x.id === firmId);
  if (!f) return db;
  const out = { ...db } as StoneDB;
  for (const k of SCOPED) (out as unknown as Record<string, { firmId?: string }[]>)[k] = ((db[k] ?? []) as { firmId?: string }[]).filter((x) => firmOf(x, db.settings) === f.id);
  // A processed block stays with the firm that cut it, wherever its lots go.
  out.blocks = db.blocks.filter((b) => blockFirm(db, b) === f.id);
  out.tally = tallyOfFirm(db, f);
  // Extraction and production are flows: they stay with the firm where they happened, wherever the block is now.
  withFlow(out, db.blocks.filter((b) => originFirm(b, db.settings) === f.id));
  out.settings = { ...db.settings, company: f.name, gstin: f.gstin, address: f.address, city: f.city, state: f.state, pincode: f.pincode, phone: f.phone || db.settings.phone, logo: f.logo ?? db.settings.logo, invoicePrefix: f.invoicePrefix, firstInvoiceNo: f.firstInvoiceNo, modules: f.modules };
  return out;
}

/** Stamps records created while a firm is selected with that firm. */
export function tagNew(before: StoneDB, after: StoneDB, firmId: string) {
  for (const k of SCOPED) {
    const old = new Set(((before[k] ?? []) as { id: string }[]).map((x) => x.id));
    for (const x of (after[k] ?? []) as { id: string; firmId?: string }[]) if (!old.has(x.id) && !x.firmId) x.firmId = firmId;
  }
}

/** 0 mine, 1 manufacturing unit, 2 distribution: the order stone moves in. */
export type FirmStage = 0 | 1 | 2;
export function firmStage(f: Firm): FirmStage {
  if (f.kind === "mine") return 0;
  if (f.kind === "processing" || f.kind === "jobwork") return 1;
  if (f.kind === "distribution" || f.kind === "trade") return 2;
  return f.modules.quarry ? 0 : f.modules.processing ? 1 : 2;
}

/**
 * Whether a move between two firms goes forward: a lot (slabs) only ever moves into distribution,
 * and nothing moves to an earlier stage than the one it is at.
 */
export function moveIsForward(kind: "block" | "lot", fromId: string, toId: string, s: StoneSettings) {
  const fs = firmsOf(s);
  const from = fs.find((f) => f.id === fromId);
  const to = fs.find((f) => f.id === toId);
  if (!to) return false;
  if (kind === "lot") return firmStage(to) === 2 && (!from || firmStage(from) < 2);
  return !from || firmStage(to) >= firmStage(from);
}

/** Moves a block or lot to another firm and records the move. Refuses a move backwards in the flow. */
export function transfer(item: Block | SlabLot, s: StoneSettings, t: Omit<Transfer, "from">) {
  const from = firmOf(item, s);
  if (!moveIsForward("lotNo" in item ? "lot" : "block", from, t.to, s)) return false;
  item.trail = [...(item.trail ?? []), { ...t, from }];
  item.firmId = t.to;
  if (!("lotNo" in item)) { delete item.factory; delete item.factoryId; } // it has left the factory it was lying at
  return true;
}

// ─── Trace: the journey of a block, lot or slab across the group ───

export type Step = { date: string; firm: string; title: string; detail: string; tone?: "move" | "sale" | "cut" };

export function journey(db: StoneDB, q: string) {
  const s = db.settings;
  const k = q.trim().toLowerCase();
  if (!k) return null;
  const slabHit = db.lots.flatMap((l) => (l.slabs ?? []).map((x) => ({ x, l }))).find(({ x }) => x.no.toLowerCase() === k);
  const lot = slabHit?.l ?? db.lots.find((l) => l.lotNo.toLowerCase() === k);
  const block = db.blocks.find((b) => b.no.toLowerCase() === k) ?? (lot?.blockId ? db.blocks.find((b) => b.id === lot.blockId) : undefined);
  if (!block && !lot) return null;
  const steps: Step[] = [];
  const firmAt = (trail: Transfer[] | undefined, now: string) => trail?.[0]?.from ?? now;
  if (block) {
    const sup = db.parties.find((p) => p.id === block.supplierId)?.company;
    const origin = firmAt(block.trail, firmOf(block, s));
    steps.push({ date: block.date, firm: origin, title: block.source === "own_mine" ? `Block ${block.no} extracted` : block.source === "import" ? `Block ${block.no} imported` : block.direct && !block.supplierId ? `Block ${block.no} added directly to stock` : `Block ${block.no} bought`, detail: [block.variety, block.source === "own_mine" ? block.mine : sup ?? block.mine, block.tonnes ? `${block.tonnes} t` : "", block.eRawanna ? `rawanna ${block.eRawanna}` : "", block.vehicleNo].filter(Boolean).join(" · ") });
    for (const t of block.trail ?? []) steps.push({ date: t.date, firm: t.to, tone: "move", title: `Moved to ${firmName(s, t.to)}`, detail: [`from ${firmName(s, t.from)}`, t.doc && `doc ${t.doc}`, t.value ? `₹${Math.round(t.value).toLocaleString("en-IN")}` : "", t.note].filter(Boolean).join(" · ") });
    if (block.godown && block.status !== "at_mine") steps.push({ date: block.receivedOn || block.date, firm: firmOf(block, s), title: `Into ${block.godown}`, detail: block.tonnes ? `${block.tonnes} t received` : "Received weight not entered yet" });
    const job = db.jobs.find((j) => j.blockId === block.id);
    if (block.processOn) steps.push({ date: block.processOn, firm: firmOf(block, s), title: "Issued for processing", detail: job?.machine ?? "" });
    const lots = db.lots.filter((l) => l.blockId === block.id || l.slabs?.some((x) => x.blockId === block.id));
    if (job || lots.length) {
      const n = lots.reduce((a, l) => a + (l.slabs?.filter((x) => x.blockId === block.id).length || l.pieces), 0);
      steps.push({ date: job?.finishedOn ?? lots[0]?.createdAt ?? "", firm: job ? firmOf(job, s) : firmAt(lots[0]?.trail, firmOf(lots[0], s)), tone: "cut", title: `Processed into ${n} slabs`, detail: `Lots ${lots.map((l) => l.lotNo).join(", ")}${job ? ` · ${job.machine}` : ""}` });
    }
    if (block.status === "sold") {
      const sale = db.sales.find((x) => x.lines.some((l) => l.blockId === block.id));
      if (sale) steps.push({ date: sale.date, firm: firmOf(sale, s), tone: "sale", title: `Sold as a block on ${sale.invoiceNo}`, detail: db.parties.find((p) => p.id === sale.customerId)?.company ?? "" });
    }
  }
  const lots = lot ? [lot] : block ? db.lots.filter((l) => l.blockId === block.id || l.slabs?.some((x) => x.blockId === block.id)) : [];
  for (const l of lots) {
    for (const t of l.trail ?? []) steps.push({ date: t.date, firm: t.to, tone: "move", title: `Lot ${l.lotNo} moved to ${firmName(s, t.to)}`, detail: [`from ${firmName(s, t.from)}`, t.doc && `doc ${t.doc}`, t.value ? `₹${Math.round(t.value).toLocaleString("en-IN")}` : "", t.note].filter(Boolean).join(" · ") });
    for (const sale of db.sales.filter((x) => x.lines.some((ln) => ln.lotId === l.id))) {
      const ln = sale.lines.find((x) => x.lotId === l.id)!;
      const mine = (ln.slabIds ?? []).filter((id) => l.slabs?.find((x) => x.id === id && (!slabHit || x.id === slabHit.x.id)));
      if (slabHit && !mine.length) continue;
      steps.push({ date: sale.date, firm: firmOf(sale, s), tone: "sale", title: `Sold on ${sale.invoiceNo}`, detail: [db.parties.find((p) => p.id === sale.customerId)?.company, `lot ${l.lotNo}`, ln.slabIds?.length ? `${slabHit ? 1 : ln.slabIds.length} slab${!slabHit && ln.slabIds.length > 1 ? "s" : ""}` : `${Math.round(ln.sqft)} sq ft`].filter(Boolean).join(" · ") });
    }
  }
  steps.sort((a, b) => a.date.localeCompare(b.date));
  const where = slabHit ? { what: `Slab ${slabHit.x.no}`, now: `${slabHit.x.status === "stock" ? "In stock" : slabHit.x.status === "sold" ? "Sold" : "Broken"} · lot ${slabHit.l.lotNo} · ${firmName(s, firmOf(slabHit.l, s))}` }
    : lot && !block ? { what: `Lot ${lot.lotNo}`, now: `${Math.round(lot.available)} sq ft in stock · ${firmName(s, firmOf(lot, s))}` }
    : { what: `Block ${block!.no}`, now: `${block!.status.replace("_", " ")} · ${firmName(s, firmOf(block!, s))}` };
  return { ...where, steps };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The Tally company that belongs to a firm: the one picked on the Tally page, else the one with the same name. */
export function tallyOfFirm(db: StoneDB, f: Firm): StoneDB["tally"] {
  const t = db.tally;
  if (!t) return undefined;
  const list = t.companies?.length ? t.companies : [t];
  const picked = db.tallyCfg?.firmCompany?.[f.id];
  if (picked) return list.find((c) => c.company === picked);
  const n = norm(f.name);
  return list.find((c) => norm(c.company) === n) ?? list.find((c) => n && (norm(c.company).includes(n) || n.includes(norm(c.company)))) ?? (list.length === 1 && firmsOf(db.settings)[0]?.id === f.id ? list[0] : undefined);
}

/** All companies in Tally added together, for the group view. */
export function groupTally(t: StoneDB["tally"]): StoneDB["tally"] {
  if (!t?.companies || t.companies.length < 2) return t;
  const cs = t.companies;
  const months = new Map<string, { m: string; sales: number; purchases: number; expenses: number }>();
  for (const c of cs) for (const m of c.months) { const x = months.get(m.m) ?? { m: m.m, sales: 0, purchases: 0, expenses: 0 }; x.sales += m.sales; x.purchases += m.purchases; x.expenses += m.expenses; months.set(m.m, x); }
  const sum = (k: "receivables" | "payables" | "cashBank" | "gstPayable") => cs.reduce((a, c) => a + c[k], 0);
  const top = (k: "topDebtors" | "topCreditors") => cs.flatMap((c) => c[k]).sort((a, b) => b.amount - a.amount).slice(0, 5);
  return { ...t, company: `${cs.length} companies`, months: [...months.values()].sort((a, b) => a.m.localeCompare(b.m)), receivables: sum("receivables"), payables: sum("payables"), cashBank: sum("cashBank"), gstPayable: sum("gstPayable"), topDebtors: top("topDebtors"), topCreditors: top("topCreditors") };
}
