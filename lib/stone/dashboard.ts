// Charts and extra key numbers for the Overview, worked out from the workspace data.
// Each chart can be drawn more than one way; the way a person picks is kept on their device.

import type { ChartSpec } from "@/lib/types";
import { daysSince, isInternal, mineWindow, saleTaxable } from "./calc";
import { isMoney, ledgers, openBills, paymentsOf, receivedOn } from "./ledger";
import { lotUnit } from "./costing";
import type { StoneDB } from "./types";

export type ChartKind = ChartSpec["kind"];
/** The ways each chart can be drawn; the first is the default. */
export const CHART_KINDS: Record<string, ChartKind[]> = {
  chart: ["bar", "line", "area"],
  cashflow: ["bar", "line", "area"],
  salesmix: ["donut", "hbar"],
  topcust: ["hbar", "donut"],
  recvage: ["bar", "donut"],
  ageing: ["bar", "donut"],
  stockmix: ["donut", "hbar"],
  quarrytrend: ["line", "bar", "area"],
};
export const KIND_LABEL: Record<ChartKind, string> = { bar: "Bars", line: "Line", area: "Area", donut: "Ring", hbar: "Bars", stacked: "Stacked" };

const KEY = "k360-chart-kinds";
export function chartKinds(): Record<string, ChartKind> {
  try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; }
}
export function saveChartKind(id: string, k: ChartKind) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...chartKinds(), [id]: k })); } catch {}
}

const W = 12;
const weeks = Array.from({ length: W }, (_, i) => W - 1 - i);
const wk = (d: string) => Math.floor(daysSince(d) / 7);
export const weekLabel = (w: number) => { const d = new Date(); d.setDate(d.getDate() - w * 7 - 6); return `${d.getDate()} ${d.toLocaleString("en-IN", { month: "short" })}`; };

/** Top n by value, the rest folded into "Others". */
function top(m: Map<string, number>, n: number) {
  const all = [...m.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const head = all.slice(0, n).map(([name, value]) => ({ name, value: Math.round(value) }));
  const rest = all.slice(n).reduce((a, [, v]) => a + v, 0);
  return rest > 0 ? [...head, { name: "Others", value: Math.round(rest) }] : head;
}

export function dashCharts(db: StoneDB, root: StoneDB, opt: { costs: boolean; quarry: boolean }, qdb: StoneDB = db): Record<string, ChartSpec | null> {
  const sales = db.sales.filter((s) => !isInternal(s));
  const party = (id: string) => db.parties.find((p) => p.id === id);
  const out: Record<string, ChartSpec | null> = {};

  // Money in and out: receipts and payments recorded in Ledgers, plus invoices ticked received before that.
  const pays = paymentsOf(db).filter(isMoney);
  const inWk = weeks.map((w) => pays.filter((p) => p.dir === "in" && wk(p.date) === w).reduce((a, p) => a + p.amount, 0)
    + sales.filter((s) => s.paid && s.paidOn && wk(s.paidOn) === w && !receivedOn(db, s.id)).reduce((a, s) => a + saleTaxable(s), 0));
  const outWk = weeks.map((w) => pays.filter((p) => p.dir === "out" && wk(p.date) === w).reduce((a, p) => a + p.amount, 0));
  const tin = inWk.reduce((a, x) => a + x, 0), tout = outWk.reduce((a, x) => a + x, 0);
  out.cashflow = opt.costs && (tin || tout) ? {
    id: "cashflow", title: "Money in and out, last 12 weeks", kind: "bar", unit: "inr", xKey: "w",
    finding: `${fmtL(tin)} received, ${fmtL(tout)} paid out${tin - tout ? ` · net ${tin >= tout ? "+" : "−"}${fmtL(Math.abs(tin - tout))}` : ""}`,
    data: weeks.map((w, i) => ({ w: weekLabel(w), in: Math.round(inWk[i]), out: Math.round(outWk[i]) })),
    series: [{ key: "in", label: "Received", tone: "accent" }, { key: "out", label: "Paid out", tone: "faint" }],
  } : null;

  // Sales by quality, last 90 days.
  const lot = (id: string) => root.lots.find((l) => l.id === id);
  const blk = (id?: string) => root.blocks.find((b) => b.id === id);
  const q = new Map<string, number>(), c = new Map<string, number>();
  for (const s of sales.filter((x) => daysSince(x.date) <= 90)) {
    for (const l of s.lines) {
      const v = (l.tonnes ?? l.sqft) * l.rate;
      const name = (l.blockId ? blk(l.blockId)?.variety : lot(l.lotId)?.variety) ?? "Other";
      q.set(name, (q.get(name) ?? 0) + v);
    }
    const who = party(s.customerId)?.company ?? "Customer";
    c.set(who, (c.get(who) ?? 0) + saleTaxable(s) - s.freight);
  }
  const mix = top(q, 5);
  out.salesmix = mix.length ? { id: "salesmix", title: "Sales by quality, 90 days", kind: "donut", unit: "inr", xKey: "name", finding: `${mix[0].name} leads with ${share(mix[0].value, mix)} of sales`, data: mix, series: [{ key: "value", label: "Sales", tone: "accent" }] } : null;
  const tc = top(c, 6);
  out.topcust = tc.length ? { id: "topcust", title: "Top customers, 90 days", kind: "hbar", unit: "inr", xKey: "name", finding: `${tc[0].name}: ${fmtL(tc[0].value)}, ${share(tc[0].value, tc)} of sales`, data: tc, series: [{ key: "value", label: "Sales", tone: "accent" }] } : null;

  // Money to collect, by how long it has been open.
  const buckets = [["Not due yet", -Infinity, 0], ["1–30 days late", 1, 30], ["31–60 days late", 31, 60], ["61–90 days late", 61, 90], ["Over 90 days late", 91, Infinity]] as const;
  const age = new Map<string, number>(buckets.map((b) => [b[0], 0]));
  if (opt.costs) for (const L of ledgers(db, "customer")) for (const b of openBills(db, L.party, "customer")) {
    const late = b.due ? daysSince(b.due) : 0;
    const k = buckets.find(([, lo, hi]) => late >= lo && late <= hi)![0];
    age.set(k, (age.get(k) ?? 0) + (b.open ?? 0));
  }
  const ra = [...age.entries()].map(([name, value]) => ({ name, value: Math.round(value) }));
  const raTotal = ra.reduce((a, x) => a + x.value, 0);
  out.recvage = opt.costs && raTotal ? { id: "recvage", title: "Money to collect, by age", kind: "bar", unit: "inr", xKey: "name", finding: `${fmtL(raTotal - ra[0].value)} of ${fmtL(raTotal)} is past its credit days`, data: ra, series: [{ key: "value", label: "To collect", tone: "accent" }] } : null;

  // Slab stock by age and by quality.
  const lots = db.lots.filter((l) => l.available > 0);
  const ab = [["Under 30 days", 0, 30], ["31–60 days", 31, 60], ["61–90 days", 61, 90], ["Over 90 days", 91, Infinity]] as const;
  const sa = ab.map(([name, lo, hi]) => ({ name, value: Math.round(lots.filter((l) => { const d = daysSince(l.createdAt); return d >= lo && d <= hi; }).reduce((a, l) => a + l.available, 0)) }));
  const saTotal = sa.reduce((a, x) => a + x.value, 0);
  const slowVal = lots.filter((l) => daysSince(l.createdAt) > 90).reduce((a, l) => a + l.available * lotUnit(root, l), 0);
  out.ageing = saTotal ? { id: "ageing", title: "Slab stock by age", kind: "bar", unit: "num", xKey: "name", finding: `${Math.round(((saTotal - sa[0].value - sa[1].value) / saTotal) * 100)}% of ${Math.round(saTotal).toLocaleString("en-IN")} sq ft is over 60 days old${opt.costs && slowVal > 0 ? ` · ${fmtL(slowVal)} at cost over 90 days` : ""}`, data: sa, series: [{ key: "value", label: "Sq ft", tone: "accent" }] } : null;
  const sm = new Map<string, number>();
  for (const l of lots) sm.set(l.variety, (sm.get(l.variety) ?? 0) + l.available);
  const smx = top(sm, 5);
  out.stockmix = smx.length ? { id: "stockmix", title: "Slab stock by quality", kind: "donut", unit: "num", xKey: "name", finding: `${smx.length} qualities · ${smx[0].name} is ${share(smx[0].value, smx)} of stock`, data: smx, series: [{ key: "value", label: "Sq ft", tone: "accent" }] } : null;

  // Quarry: tonnes out and cost per tonne, week by week.
  if (opt.quarry) {
    const t = weeks.map((w) => qdb.blocks.filter((b) => b.source === "own_mine" && wk(b.date) === w).reduce((a, b) => a + (b.tonnes || b.billedTonnes), 0));
    const cost = weeks.map((w) => db.mineCosts.filter((x) => wk(x.date) === w).reduce((a, x) => a + x.amount, 0));
    const m = mineWindow(qdb, 84);
    out.quarrytrend = t.some(Boolean) ? {
      id: "quarrytrend", title: opt.costs ? "Quarry output and cost per tonne" : "Quarry output, tonnes a week", kind: "line", unit: opt.costs ? "inr" : "num", xKey: "w",
      finding: `${Math.round(t.reduce((a, x) => a + x, 0)).toLocaleString("en-IN")} t in 12 weeks${opt.costs && m.perTonne ? ` at ${fmtL(m.perTonne)} a tonne on average` : ""}`,
      // Cost per tonne only for weeks that sent out stone; a week with no output would read as ₹0 a tonne.
      data: weeks.map((w, i) => ({ w: weekLabel(w), i })).filter((x) => !opt.costs || t[x.i] > 0).map(({ w, i }): Record<string, string | number> => (opt.costs ? { w, pt: Math.round(cost[i] / t[i]) } : { w, t: Math.round(t[i] * 10) / 10 })),
      series: [opt.costs ? { key: "pt", label: "₹ per tonne", tone: "accent" } : { key: "t", label: "Tonnes", tone: "accent" }],
    } : null;
  } else out.quarrytrend = null;
  return out;
}

const share = (v: number, xs: { value: number }[]) => `${Math.round((v / Math.max(1, xs.reduce((a, x) => a + x.value, 0))) * 100)}%`;
function fmtL(n: number) {
  const a = Math.abs(n);
  return a >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `₹${(n / 1e5).toFixed(2)} L` : `₹${Math.round(n).toLocaleString("en-IN")}`;
}

/** Extra key numbers: money collected and owed, quarry, yield, selling rate, slow stock. */
export function moreKpis(db: StoneDB, root: StoneDB, qdb: StoneDB = db) {
  const sales = db.sales.filter((s) => !isInternal(s));
  const pays = paymentsOf(db).filter(isMoney);
  const last = (d: string, n = 30) => daysSince(d) <= n;
  const collected = pays.filter((p) => p.dir === "in" && last(p.date)).reduce((a, p) => a + p.amount, 0)
    + sales.filter((s) => s.paid && s.paidOn && last(s.paidOn) && !receivedOn(db, s.id)).reduce((a, s) => a + saleTaxable(s), 0);
  // Balances under ₹1 are rounding on GST bills, not money owed.
  const payable = (["supplier", "vendor", "transporter", "jobworker", "factory"] as const).reduce((a, k) => a + ledgers(db, k).reduce((x, l) => x + (l.balance >= 1 ? l.balance : 0), 0), 0);
  const overdue = ledgers(db, "customer").reduce((a, l) => a + l.overdue, 0);
  const slabLines = sales.filter((s) => last(s.date)).flatMap((s) => s.lines.filter((l) => !l.blockId));
  const sq = slabLines.reduce((a, l) => a + l.sqft, 0);
  const val = slabLines.reduce((a, l) => a + (l.tonnes ?? l.sqft) * l.rate, 0);
  const jobsT = db.jobs.reduce((a, j) => a + (root.blocks.find((b) => b.id === j.blockId)?.tonnes ?? 0), 0);
  const jobsSq = db.jobs.reduce((a, j) => a + j.sqft, 0);
  const slow = db.lots.filter((l) => l.available > 0 && daysSince(l.createdAt) > 90);
  const atMine = db.blocks.filter((b) => b.status === "at_mine");
  return {
    collected, payable, overdue, avgRate: sq ? val / sq : 0, soldSqft: sq, yieldSqT: jobsT ? jobsSq / jobsT : 0,
    slowSqft: slow.reduce((a, l) => a + l.available, 0), slowLots: slow.length,
    atMine: atMine.length, atMineT: atMine.reduce((a, b) => a + (b.tonnes || b.billedTonnes), 0), extracted30: mineWindow(qdb, 30).tonnes,
  };
}
