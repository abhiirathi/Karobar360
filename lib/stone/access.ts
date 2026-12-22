// What one person of the team gets to see, and what becomes of what they save.
//
// The same rules run in two places: on the server for the web account (app/api/stone/data), and in the pen drive
// edition, which has no server (lib/stone/store.ts). Neither screen nor browser is trusted to hold anything back:
//   viewFor  → the records cut down to this person: their firms only, money fields blank without the costs right
//   mergeFor → what they saved, put back over the full records: hidden records and figures stay as they were
import { blockCost, jobCost } from "./calc";
import { blockFirm, firmOf, firmsOf, originFirm, tallyOfFirm } from "./firms";
import { spreadJobCost } from "./jobout";
import { ALL_SECTIONS, COST_FIELDS, level, sectionAccess, type AreaKey, type Perms, type Section } from "./perm";
import type { Block, Payment, SawJob, Slab, SlabLot, StoneDB, StoneSettings, Stores, TallyData, Transfer } from "./types";

export type Secs = Partial<Record<Section, unknown>>;
type Rec = Record<string, unknown> & { id: string; firmId?: string };

/** Sections whose records belong to one firm of the group. The rest (masters, stores, settings) are the group's. */
const SCOPED: Section[] = ["blocks", "lots", "sales", "mineCosts", "jobs", "shipments", "damages", "jobwork", "labour", "payments", "counts", "sawRuns", "quotes"];

const recs = (v: unknown) => (Array.isArray(v) ? (v as Rec[]) : []);
const copy = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));

/** Nothing is held back from this person in the sections they can open. */
export const seesAll = (p: Perms) => p.costs && !p.firms?.length;

/** The sections needed to work out what someone with limits may see (which firm cut a block, what a block cost…). */
export const NEEDED: Section[] = ["settings", "blocks", "jobs", "lots", "tallyCfg"];

// ─── Firms ───

/** Whether a record is in one of this person's firms. A quarry keeps seeing the blocks it extracted after they move on. */
function firmTest(full: Secs, p: Perms): (s: Section, r: Rec) => boolean {
  const st = (full.settings ?? {}) as StoneSettings;
  if (!p.firms?.length || firmsOf(st).length < 2) return () => true;
  const mine = new Set(p.firms);
  const jobs = new Map(recs(full.jobs).map((j) => [(j as unknown as SawJob).blockId, j]));
  return (s, r) => {
    if (s !== "blocks") return mine.has(firmOf(r, st));
    const b = r as unknown as Block, job = jobs.get(b.id);
    return mine.has(blockFirm({ settings: st, jobs: job ? [job] : [] } as unknown as StoneDB, b)) || mine.has(firmOf(b, st)) || mine.has(originFirm(b, st));
  };
}

/**
 * What is left of another firm's record: its number and links, so numbers are not given twice and a lot can still
 * name the block it was cut from. No parties, prices, stock or photos. The app never lists these.
 */
function shadow(s: Section, r: Rec): Rec | null {
  const trail = (r.trail as Transfer[] | undefined)?.map((t) => ({ date: t.date, from: t.from, to: t.to, doc: "", value: 0, note: "" }));
  if (s === "blocks") {
    const b = r as unknown as Block;
    return { id: b.id, no: b.no, variety: b.variety, stoneType: b.stoneType, source: b.source, supplierId: "", mine: "", leaseNo: "", date: b.date, l: 0, w: 0, h: 0, tonnes: 0, billedTonnes: 0, weighSlip: "", rate: 0, rateBasis: b.rateBasis, royalty: 0, dmft: 0, eRawanna: "", ewayBill: "", invoiceNo: "", vehicleNo: "", driver: "", driverPhone: "", transporterId: "", freight: 0, loading: 0, otherCost: 0, importCost: 0, shipmentId: "", grade: b.grade, defects: "", photos: [], status: b.status, receivedOn: b.receivedOn, damageAlloc: 0, notes: "", firmId: b.firmId, ...(trail ? { trail } : {}) } as unknown as Rec;
  }
  if (s === "lots") {
    const l = r as unknown as SlabLot;
    return { id: l.id, lotNo: l.lotNo, blockId: l.blockId, shipmentId: "", variety: l.variety, stoneType: l.stoneType, thicknessMm: l.thicknessMm, finish: l.finish, grade: l.grade, pieces: 0, sqft: 0, available: 0, cost: 0, listRate: 0, site: l.site, location: "", createdAt: l.createdAt, firmId: l.firmId, ...(trail ? { trail } : {}) } as unknown as Rec;
  }
  if (s === "jobs") {
    // The sq ft sawn stays: each lot's share of stores is worked out over everything sawn that month.
    const j = r as unknown as SawJob;
    return { id: j.id, blockId: j.blockId, machine: "", startedOn: j.startedOn, finishedOn: j.finishedOn, thicknessMm: 0, slabs: 0, slabL: 0, slabW: 0, sqft: j.sqft, rejectSqft: j.rejectSqft, hours: 0, power: 0, blades: 0, resin: 0, netting: 0, polishing: 0, labour: 0, other: 0, finish: "", grade: j.grade, lotId: "", firmId: j.firmId } as unknown as Rec;
  }
  return null;
}

// ─── Costs ───

type Jw = NonNullable<Block["jw"]>;

/** A record without its purchase rates and costs. */
function blank(s: Section, r: Rec): Rec {
  const x = { ...r };
  for (const k of COST_FIELDS[s] ?? []) if (k in x) { if (k === "imp") delete x[k]; else x[k] = 0; }
  if (s === "blocks" && x.jw) x.jw = { ...(x.jw as Jw), rate: 0, freightOut: 0, costs: [] };
  if ((s === "blocks" || s === "lots") && x.trail) x.trail = (x.trail as Transfer[]).map((t) => ({ ...t, value: 0, ...(t.freight ? { freight: 0 } : {}) }));
  return x;
}

/** Puts the stored costs back on a record saved by someone who never saw them. */
function unblank(s: Section, next: Rec, old: Rec) {
  for (const k of COST_FIELDS[s] ?? []) { if (k in old) next[k] = copy(old[k]); else if (k !== "imp") delete next[k]; }
  const jw = next.jw as Jw | undefined, was = old.jw as Jw | undefined;
  if (s === "blocks" && jw && was) Object.assign(jw, { rate: was.rate, freightOut: was.freightOut, costs: copy(was.costs) });
  const trail = next.trail as Transfer[] | undefined, before = old.trail as Transfer[] | undefined;
  trail?.forEach((t, i) => { const o = before?.[i]; if (o && o.from === t.from && o.to === t.to) { t.value = o.value; if (o.freight !== undefined) t.freight = o.freight; } });
}

const blankStores = (d: Stores | null | undefined) => d && { ...d, items: (d.items ?? []).map((x) => ({ ...x, rate: 0 })), moves: (d.moves ?? []).map((x) => ({ ...x, rate: 0 })) };

/** Without the costs right, money paid out (suppliers, vendors, transporters, job workers) is not shown at all. */
const hiddenPay = (p: Perms, r: Rec) => !p.costs && (r as unknown as Payment).dir === "out";

// ─── Seeing ───

/** The records as this person may have them. `full` needs the sections in NEEDED as well as the ones asked for. */
export function viewFor(full: Secs, p: Perms, want: Iterable<Section>): Secs {
  const out: Secs = {};
  if (seesAll(p)) { for (const s of want) out[s] = full[s]; return out; }
  const inFirm = firmTest(full, p);
  for (const s of want) {
    const v = full[s];
    if (s === "stores") { out[s] = p.costs ? v : blankStores(v as Stores); continue; }
    if (s === "tally") { out[s] = tallyFor(full, p); continue; }
    if (!Array.isArray(v)) { out[s] = v; continue; }
    out[s] = (v as Rec[]).flatMap((r) => {
      if (s === "payments" && hiddenPay(p, r)) return [];
      if (SCOPED.includes(s) && !inFirm(s, r)) { const x = shadow(s, r); return x ? [x] : []; }
      return [p.costs ? r : blank(s, r)];
    });
  }
  return out;
}

/** Figures from Tally, only of the companies behind this person's firms. */
function tallyFor(full: Secs, p: Perms): unknown {
  const t = full.tally as TallyData | null | undefined;
  const firms = firmsOf(full.settings as StoneSettings | undefined);
  if (!t || !p.firms?.length || firms.length < 2) return t ?? null;
  const db = { settings: full.settings, tally: t, tallyCfg: full.tallyCfg ?? undefined } as unknown as StoneDB;
  const list = firms.filter((f) => p.firms!.includes(f.id)).map((f) => tallyOfFirm(db, f)).filter((x): x is TallyData => !!x);
  if (!list.length) return null;
  const { companies: _c, ...first } = list[0];
  return { ...first, syncedAt: t.syncedAt, companies: list.map(({ companies: _x, ...c }) => c) };
}

// ─── Saving ───

const edits = (p: Perms, ...a: AreaKey[]) => a.some((k) => level(p, k) === "edit");

/**
 * Some areas touch a section only in passing: an invoice takes slabs out of a lot, a receipt marks an invoice paid.
 * Someone with only that right may change just those fields, and may not add or remove records there.
 * Null when the person holds the section's own right.
 */
function passing(s: Section, p: Perms): { fields: string[]; add?: (r: Rec, full: Secs) => boolean } | null {
  if (s === "lots" && !edits(p, "stock", "processing", "trade")) {
    return {
      fields: ["slabs", "pieces", "sqft", "available", "reserves", ...(edits(p, "blocks") ? ["note"] : [])],
      // Slabs back from an outside job worker become a lot of that block.
      add: (r, full) => edits(p, "blocks") && recs(full.blocks).some((b) => b.id === r.blockId && !!b.jw),
    };
  }
  if (s === "blocks" && !edits(p, "blocks", "quarry", "processing", "trade")) return { fields: ["status", "firmId", "trail", "godown", "factory", "factoryId", "receivedOn", "vehicleNo"] };
  if (s === "sales" && !edits(p, "sales")) return { fields: ["paid", "paidOn"] };
  if (s === "jobwork" && !edits(p, "jobwork", "processing", "blocks")) return { fields: ["bills"] };
  return null;
}

/** Job work bills changed by a receipt: only whether each is paid. */
function billsPaid(next: unknown, old: unknown) {
  const now = new Map(recs(next).map((b) => [b.id, b]));
  return recs(old).map((b) => {
    const n = now.get(b.id) as { paid?: boolean; paidOn?: string } | undefined;
    if (!n) return b;
    const { paidOn: _p, ...rest } = b as Rec & { paidOn?: string };
    return { ...rest, paid: !!n.paid, ...(n.paidOn ? { paidOn: n.paidOn } : {}) };
  });
}

/**
 * What to store when this person saves `items`: their changes, with every record and figure they could not see kept as
 * it is in `full`. Returns the sections of `items` only. `full` needs NEEDED as well as the saved sections.
 */
export function mergeFor(full: Secs, items: Secs, p: Perms): Secs {
  const out: Secs = {};
  const inFirm = firmTest(full, p);
  const limitedFirms = !!p.firms?.length && firmsOf(full.settings as StoneSettings | undefined).length > 1;
  for (const s of Object.keys(items) as Section[]) {
    const sent = copy(items[s]);
    if (s === "stores") { out[s] = p.costs ? sent : mergeStores(full.stores as Stores, sent as Stores); continue; }
    const pass = passing(s, p);
    if (!Array.isArray(sent) || (seesAll(p) && !pass)) { out[s] = sent; continue; }
    const st = full.settings as StoneSettings;
    const now = new Map((sent as Rec[]).map((r) => [r.id, r]));
    const result: Rec[] = [];
    const known = new Set<string>();
    for (const old of recs(full[s])) {
      known.add(old.id);
      const hidden = (s === "payments" && hiddenPay(p, old)) || (SCOPED.includes(s) && !inFirm(s, old));
      const next = now.get(old.id);
      if (hidden) { result.push(old); continue; }
      if (!next) { if (pass) result.push(old); continue; } // deleted, by someone who may
      if (!p.costs) unblank(s, next, old);
      if (!pass) { result.push(next); continue; }
      const kept: Rec = { ...old };
      for (const k of pass.fields) { if (k === "bills") kept.bills = billsPaid(next.bills, old.bills); else if (k in next) kept[k] = next[k]; else delete kept[k]; }
      result.push(kept);
    }
    for (const r of sent as Rec[]) {
      if (known.has(r.id)) continue;
      if (pass && !pass.add?.(r, full)) continue;
      if (s === "payments" && hiddenPay(p, r)) continue;
      // A new record belongs to one of their firms (or left one of them: part of a lot sent on to the depot).
      if (limitedFirms && SCOPED.includes(s) && !inFirm(s, r) && !p.firms!.includes((r.trail as Transfer[] | undefined)?.[0]?.from ?? "") && !(r.trail as Transfer[] | undefined)?.some((t) => p.firms!.includes(t.from))) r.firmId = p.firms![0];
      if (limitedFirms && SCOPED.includes(s) && !r.firmId && !p.firms!.includes(firmOf(r, st))) r.firmId = p.firms![0];
      result.push(r);
    }
    out[s] = result;
  }
  if (!p.costs && out.lots) costLots(full, out);
  return out;
}

function mergeStores(old: Stores | null | undefined, next: Stores): Stores {
  const d = next ?? { items: [], moves: [] };
  for (const key of ["items", "moves"] as const) {
    const prev = new Map<string, { rate: number }>((old?.[key] ?? []).map((x) => [x.id, x]));
    for (const x of d[key] ?? []) { const o = prev.get(x.id); if (o) x.rate = o.rate; }
  }
  return d;
}

/**
 * Costs of lots saved by someone who cannot see costs: their screen worked them out from blanks. Worked out again here
 * from the real figures, the way the app does it: slabs moved between lots carry their old lot's cost per sq ft,
 * and slabs cut from a block share the cost of the block and its sawing by sq ft.
 */
function costLots(full: Secs, out: Secs) {
  const before = recs(full.lots) as unknown as SlabLot[];
  const after = recs(out.lots) as unknown as SlabLot[];
  const was = new Map(before.map((l) => [l.id, l]));
  const home = new Map<string, SlabLot>();
  for (const l of before) for (const s of l.slabs ?? []) home.set(s.id, l);
  const unit = (l: SlabLot) => (l.sqft > 0 ? l.cost / l.sqft : 0);
  const delta = new Map<string, number>();
  const cut = new Set<string>();
  for (const l of after) {
    for (const s of (l.slabs ?? []) as Slab[]) {
      const from = home.get(s.id);
      if (!from) { if (l.blockId) cut.add(l.blockId); continue; }
      if (from.id === l.id || s.status === "broken") continue;
      const share = unit(from) * s.sqft;
      delta.set(l.id, (delta.get(l.id) ?? 0) + share);
      delta.set(from.id, (delta.get(from.id) ?? 0) - share);
    }
  }
  for (const l of after) {
    const d = delta.get(l.id);
    if (d === undefined) continue;
    l.cost = Math.max(0, Math.round((was.get(l.id)?.cost ?? 0) + d));
  }
  const blocks = recs(out.blocks ?? full.blocks) as unknown as Block[];
  const jobs = recs(out.jobs ?? full.jobs) as unknown as SawJob[];
  for (const id of cut) {
    const b = blocks.find((x) => x.id === id), b0 = (recs(full.blocks) as unknown as Block[]).find((x) => x.id === id);
    if (!b || !b0) continue; // the block itself is new: nobody has typed its cost yet
    if (b.jw) { spreadJobCost({ blocks, lots: after } as unknown as StoneDB, id); continue; }
    const job = jobs.find((j) => j.blockId === id), job0 = (recs(full.jobs) as unknown as SawJob[]).find((j) => j.blockId === id);
    const mine = after.filter((l) => l.blockId === id), mine0 = before.filter((l) => l.blockId === id);
    const sq = mine.reduce((a, l) => a + l.sqft, 0), sq0 = mine0.reduce((a, l) => a + l.sqft, 0);
    const total = blockCost(b) + (job ? jobCost(job) : 0), total0 = blockCost(b0) + (job0 ? jobCost(job0) : 0);
    for (const l of mine) {
      const o = was.get(l.id);
      const extra = o ? Math.max(0, o.cost - (sq0 ? (total0 * o.sqft) / sq0 : 0)) : 0;
      l.cost = Math.round((sq ? (total * l.sqft) / sq : 0) + extra);
    }
  }
}

// ─── Pen drive edition: the same, over the records on the drive ───

const secsOf = (db: StoneDB): Secs => db as unknown as Secs;

/** The drive's records as someone of its team sees them. Sections they cannot open are empty. */
export function driveView(full: StoneDB, p: Perms): StoneDB {
  const empty = Object.fromEntries(ALL_SECTIONS.map((s) => [s, Array.isArray(secsOf(full)[s]) ? [] : undefined]));
  return { v: 1, ...empty, stores: { items: [], moves: [] }, ...viewFor(secsOf(full), p, sectionAccess(p).read), settings: full.settings } as unknown as StoneDB;
}

/** Their change put over the full records. Null when it touches a section they may not change. */
export function driveSave(full: StoneDB, before: StoneDB, after: StoneDB, p: Perms): StoneDB | null {
  const { write } = sectionAccess(p);
  const changed = ALL_SECTIONS.filter((s) => s !== "tally" && JSON.stringify(secsOf(before)[s]) !== JSON.stringify(secsOf(after)[s]));
  if (changed.some((s) => !write.has(s))) return null;
  return { ...full, ...mergeFor(secsOf(full), Object.fromEntries(changed.map((s) => [s, secsOf(after)[s]])) as Secs, p) } as StoneDB;
}
