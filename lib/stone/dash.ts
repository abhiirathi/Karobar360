// Figures for the dashboard: one time range, the same range before it for comparison,
// and the key number of each part of the business (blocks at the mine, slabs produced, sq ft to sell).
import { blockCost, cashPart, isInternal, purchaseValue, saleCost, saleTaxable } from "./calc";
import { lotCost, lotUnit } from "./costing";
import { inTransit, readyToProcess } from "./godowns";
import { isMoney, ledgers, owed, paymentsOf, receivedOn } from "./ledger";
import { freeSqft } from "./reserve";
import { blockInDistribution, lotInDistribution, lotSellable } from "./flow";
import { isDirectBlock } from "./directblock";
import type { Block, StoneDB } from "./types";

export type Range = "7d" | "30d" | "90d" | "fy" | "12m";
export const RANGES: { key: Range; label: string; short: string }[] = [
  { key: "7d", label: "Last 7 days", short: "7 days" },
  { key: "30d", label: "Last 30 days", short: "30 days" },
  { key: "90d", label: "Last 90 days", short: "90 days" },
  { key: "fy", label: "This financial year", short: "this year" },
  { key: "12m", label: "Last 12 months", short: "12 months" },
];
export const isRange = (v: unknown): v is Range => RANGES.some((r) => r.key === v);

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type Bucket = { label: string; from: string; to: string; pFrom: string; pTo: string };
export type Span = { from: string; to: string; pFrom: string; pTo: string; days: number; buckets: Bucket[]; vs: string };

/** The dates a range covers, the same stretch before it, and the points of its chart (days, weeks or months). */
export function span(range: Range, now = new Date()): Span {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === "fy" || range === "12m") {
    const start = range === "fy" ? new Date(today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1, 3, 1) : new Date(today.getFullYear(), today.getMonth() - 11, 1);
    const buckets: Bucket[] = [];
    for (let m = new Date(start); m <= today; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
      const end = new Date(m.getFullYear(), m.getMonth() + 1, 0);
      const pm = new Date(m.getFullYear() - 1, m.getMonth(), 1), pe = new Date(m.getFullYear() - 1, m.getMonth() + 1, 0);
      buckets.push({ label: `${MON[m.getMonth()]} ${String(m.getFullYear()).slice(2)}`, from: iso(m), to: iso(end < today ? end : today), pFrom: iso(pm), pTo: iso(end < today ? pe : new Date(today.getFullYear() - 1, today.getMonth(), today.getDate())) });
    }
    const pFrom = new Date(start.getFullYear() - 1, start.getMonth(), 1);
    return { from: iso(start), to: iso(today), pFrom: iso(pFrom), pTo: iso(new Date(today.getFullYear() - 1, today.getMonth(), today.getDate())), days: Math.round((+today - +start) / 864e5) + 1, buckets, vs: range === "fy" ? "on last year" : "on the 12 months before" };
  }
  const n = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  // Points on the chart: days for a week, three days for a month, weeks for a quarter.
  const step = range === "90d" ? 7 : range === "30d" ? 3 : 1;
  const start = addDays(today, -(n - 1));
  const buckets: Bucket[] = [];
  for (let i = 0; i < n; i += step) {
    const a = addDays(start, i), b = addDays(start, Math.min(n - 1, i + step - 1));
    buckets.push({ label: `${a.getDate()} ${MON[a.getMonth()]}`, from: iso(a), to: iso(b), pFrom: iso(addDays(a, -n)), pTo: iso(addDays(b, -n)) });
  }
  return { from: iso(start), to: iso(today), pFrom: iso(addDays(start, -n)), pTo: iso(addDays(today, -n)), days: n, buckets, vs: `on the ${n} days before` };
}

const inside = (d: string | undefined, a: string, b: string) => !!d && d.slice(0, 10) >= a && d.slice(0, 10) <= b;
const w = (b: Block) => b.tonnes || b.billedTonnes || 0;

/** Every figure the dashboard shows for one view (a firm, or the group) and one range. */
export function dashFigures(db: StoneDB, root: StoneDB, quarry: StoneDB, range: Range) {
  const sp = span(range);
  const sales = db.sales.filter((s) => !isInternal(s));
  const unit = (l: StoneDB["lots"][number]) => lotUnit(root, l);
  const money = (a: string, b: string) => {
    const xs = sales.filter((s) => inside(s.date, a, b));
    const revenue = xs.reduce((t, s) => t + saleTaxable(s), 0);
    const freight = xs.reduce((t, s) => t + s.freight, 0);
    const cost = xs.reduce((t, s) => t + saleCost(s, root.lots, root.blocks, unit), 0);
    const cash = xs.reduce((t, s) => t + cashPart(s), 0); // profit at the actual rate
    const sqft = xs.reduce((t, s) => t + s.lines.filter((l) => !l.blockId).reduce((u, l) => u + l.sqft, 0), 0);
    return { revenue, profit: revenue + cash - freight - cost, invoices: xs.length, sqft, list: xs };
  };
  const now = money(sp.from, sp.to);
  const before = money(sp.pFrom, sp.pTo);
  // Revenue builds up over the range (so far, against the same point of the range before); profit and sq ft per point.
  let runNow = 0, runBefore = 0;
  const series = sp.buckets.map((k) => {
    const c = money(k.from, k.to), p = money(k.pFrom, k.pTo);
    runNow += c.revenue; runBefore += p.revenue;
    const tonnes = quarry.blocks.filter((b) => b.source === "own_mine" && inside(b.date, k.from, k.to)).reduce((a, b) => a + w(b), 0);
    const cut = db.jobs.filter((j) => inside(j.finishedOn, k.from, k.to)).reduce((a, j) => a + (j.sqft - (j.rejectSqft || 0)), 0);
    return { label: k.label, revenue: Math.round(runNow), before: Math.round(runBefore), inPoint: Math.round(c.revenue), profit: Math.round(c.profit), sqft: Math.round(c.sqft), tonnes: Math.round(tonnes * 10) / 10, cut: Math.round(cut) };
  });

  // Customers by sales in the range: the top three and their share of the total.
  const byCust = new Map<string, number>();
  for (const s of now.list) byCust.set(s.customerId, (byCust.get(s.customerId) ?? 0) + saleTaxable(s));
  const top = [...byCust.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, v]) => ({ name: root.parties.find((p) => p.id === id)?.company ?? "Customer", value: v, share: now.revenue ? v / now.revenue : 0 }));

  // Mines: blocks lying at the quarry now, and what came out in the range (every block the mine extracted).
  const atMine = db.blocks.filter((b) => b.status === "at_mine");
  const extracted = quarry.blocks.filter((b) => b.source === "own_mine" && inside(b.date, sp.from, sp.to));
  const quarryCost = quarry.mineCosts.filter((c) => inside(c.date, sp.from, sp.to)).reduce((a, c) => a + c.amount, 0);
  const extractedT = extracted.reduce((a, b) => a + w(b), 0);

  // Manufacturing: slabs that came off the saws in the range.
  const sawn = db.jobs.filter((j) => inside(j.finishedOn, sp.from, sp.to));
  const slabs = sawn.reduce((a, j) => a + (j.slabs || 0), 0);
  const slabSqft = sawn.reduce((a, j) => a + (j.sqft - (j.rejectSqft || 0)), 0);
  const sawnT = sawn.reduce((a, j) => a + w(root.blocks.find((b) => b.id === j.blockId) ?? ({ tonnes: 0, billedTonnes: 0 } as Block)), 0);
  const newLots = db.lots.filter((l) => l.blockId && inside(l.createdAt, sp.from, sp.to));
  const newLotSqft = newLots.reduce((a, l) => a + l.sqft, 0);
  const slabCostSqft = newLotSqft ? newLots.reduce((a, l) => a + lotCost(root, l), 0) / newLotSqft : 0;
  const slabsBefore = db.jobs.filter((j) => inside(j.finishedOn, sp.pFrom, sp.pTo)).reduce((a, j) => a + (j.slabs || 0), 0);

  // Distribution: free sq ft that can be sold today (not reserved; at the depot when the business has one).
  const forSale = db.lots.filter((l) => l.available > 0 && lotSellable(l, root));
  const sellSqft = forSale.reduce((a, l) => a + freeSqft(l), 0);
  const sellList = forSale.reduce((a, l) => a + freeSqft(l) * (l.listRate || 0), 0);

  // Work in flight, in the order stone moves.
  const live = db.lots.filter((l) => l.available > 0);
  const flight = {
    atMine: atMine.length,
    transit: db.blocks.filter(inTransit).length,
    atUnit: db.blocks.filter((b) => readyToProcess(b) && !blockInDistribution(b, root.settings)).length,
    distBlocks: db.blocks.filter((b) => blockInDistribution(b, root.settings)).length,
    onSaw: db.blocks.filter((b) => b.status === "processing").length,
    unitSqft: live.filter((l) => !lotInDistribution(l, root.settings)).reduce((a, l) => a + l.available, 0),
    distSqft: live.filter((l) => lotInDistribution(l, root.settings)).reduce((a, l) => a + l.available, 0),
    soldSqft: now.sqft,
  };

  const dues = owed(db, "customer");

  // Money in and out: what we owe (each party on its own, as in Ledgers), bought and collected in the range.
  const own = new Set(root.parties.filter((p) => p.ownFirm).map((p) => p.id));
  const payable = (["supplier", "vendor", "transporter", "jobworker", "factory"] as const).reduce((a, k) => a + ledgers(db, k).reduce((x, l) => x + (l.balance >= 1 ? l.balance : 0), 0), 0);
  const bought = db.blocks.filter((b) => b.source !== "own_mine" && !isDirectBlock(b) && !own.has(b.supplierId) && inside(b.date, sp.from, sp.to)).reduce((a, b) => a + (b.source === "import" ? b.importCost || purchaseValue(b) : purchaseValue(b)), 0)
    + db.lots.filter((l) => l.source === "purchase" && !own.has(l.supplierId ?? "") && inside(l.createdAt, sp.from, sp.to)).reduce((a, l) => a + (l.buyValue ?? 0), 0)
    + (db.stores?.moves ?? []).filter((m) => m.kind === "in" && inside(m.date, sp.from, sp.to)).reduce((a, m) => a + m.qty * m.rate, 0);
  const collected = paymentsOf(db).filter((x) => x.dir === "in" && isMoney(x) && inside(x.date, sp.from, sp.to)).reduce((a, x) => a + x.amount, 0)
    + sales.filter((s) => s.paid && inside(s.paidOn, sp.from, sp.to) && !receivedOn(db, s.id)).reduce((a, s) => a + saleTaxable(s), 0);
  const liveRecords = db.blocks.filter((b) => b.status === "at_mine" || b.status === "godown" || b.status === "processing").length + live.length + sales.filter((s) => !s.paid).length;
  const change = (a: number, b: number) => (b > 0 ? (a - b) / b : undefined);

  return {
    sp, now, before, series, top,
    revenueChange: change(now.revenue, before.revenue),
    profitChange: change(now.profit, before.profit),
    mine: { atMine: atMine.length, atMineT: atMine.reduce((a, b) => a + w(b), 0), atMineValue: atMine.reduce((a, b) => a + blockCost(b), 0), extracted: extracted.length, extractedT, quarryCost, perTonne: extractedT ? quarryCost / extractedT : 0 },
    unit: { slabs, slabSqft, slabsChange: change(slabs, slabsBefore), yieldSqT: sawnT ? slabSqft / sawnT : 0, blocksAtUnit: flight.atUnit + flight.onSaw, blocksAtUnitT: db.blocks.filter((b) => (readyToProcess(b) && !blockInDistribution(b, root.settings)) || b.status === "processing").reduce((a, b) => a + w(b), 0), slabCostSqft },
    dist: { sqft: sellSqft, lots: forSale.length, listValue: sellList },
    flight, dues, liveRecords, hasSales: sales.length > 0,
    cash: { payable: payable < 1 ? 0 : payable, bought, collected },
  };
}
export type DashFigures = ReturnType<typeof dashFigures>;
