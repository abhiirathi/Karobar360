"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Check, ChevronRight, Palette, SlidersHorizontal } from "lucide-react";
import { blockCost, isInternal, cbm, checkGstin, daysSince, freeDaysLeft, lakh, mineWindow, mipCheck, n0, n2, purchaseValue, rs, rs2, saleCost, saleTaxable, saleTotals, weightCheck } from "@/lib/stone/calc";
import { DASH_WIDGETS, hasBlocks, jobOnly, tallyOf } from "@/lib/stone/modules";
import { billTotals, jobsOf, leftOf, rentDays, unbilled } from "@/lib/stone/jobwork";
import { lotCost, lotUnit, storesAlloc } from "@/lib/stone/costing";
import { onHand, storesOf } from "@/lib/stone/stores";
import { slabCount } from "@/lib/stone/slabs";
import { expired, reservations } from "@/lib/stone/reserve";
import { firmOf, kindLabel } from "@/lib/stone/firms";
import { owed } from "@/lib/stone/ledger";
import { MAX_BLOCK_T } from "@/lib/stone/required";
import type { AreaKey } from "@/lib/stone/perm";
import { TallyPanel } from "./TallyView";
import { Drawer } from "./ui";
import { ImportBanner } from "./ImportData";
import { navFor, type Ctx, type View } from "./StoneApp";
import { Panel } from "@/components/Panels";
import { Spark } from "@/components/Charts";
import { ChartBody } from "@/components/Charts";
import { fullDate } from "@/lib/format";
import type { ChartSpec, KPI } from "@/lib/types";
import { quarryDb } from "@/lib/stone/flow";
import { CHART_KINDS, KIND_LABEL, chartKinds, dashCharts, moreKpis, saveChartKind, type ChartKind } from "@/lib/stone/dashboard";
import { THEMES, applyTheme, isTheme, myTheme, setMyTheme, type ThemeKey } from "@/lib/stone/themes";
import { delta, fmt } from "@/lib/format";

type Alert = { tone: "neg" | "warn"; text: ReactNode; go: [View, string?] };

export default function Overview({ ctx }: { ctx: Ctx }) {
  const { db, go } = ctx;
  const sales = db.sales.filter((x) => !isInternal(x)); // challans to our own unit move stock, they are not sales
  const S = db.settings;
  const [custom, setCustom] = useState(false);
  const [sure, setSure] = useState(false);
  const b = db.blocks;
  const sum = (xs: typeof b) => xs.reduce((a, x) => a + (x.tonnes || x.billedTonnes), 0);
  const atMine = b.filter((x) => x.status === "at_mine");
  const yard = b.filter((x) => x.status === "godown");
  const onSaw = b.filter((x) => x.status === "processing");
  const transit = yard.filter((x) => !x.tonnes); // in a godown, received weight not entered yet
  const unitLots = db.lots.filter((l) => l.site === "unit" && l.available > 0);
  const depotLots = db.lots.filter((l) => l.site === "depot" && l.available > 0);
  const soldMonth = sales.filter((s) => daysSince(s.date) <= 30).reduce((a, s) => a + s.lines.reduce((x, l) => x + l.sqft, 0), 0);
  const party = (id: string) => db.parties.find((p) => p.id === id);

  // Blocks lying at our own quarry are stock too.
  const blockVal = [...atMine, ...yard, ...onSaw].reduce((a, x) => a + blockCost(x), 0);
  const unit = (l: (typeof db.lots)[number]) => lotUnit(ctx.root, l);
  const slabVal = db.lots.reduce((a, l) => a + l.available * unit(l), 0);
  // Quarry figures count every block this mine extracted, also the ones already sent on.
  const qdb = useMemo(() => quarryDb(ctx.root, db, ctx.firm?.id ?? null), [ctx.root, db, ctx.firm?.id]);
  const mm = mineWindow(qdb, 30);
  // Receivable per customer from their ledgers, the same figure as Sales and Ledgers.
  const rec = useMemo(() => owed(db, "customer"), [db]);
  const recv = rec.due;
  const recent = db.lots.filter((l) => daysSince(l.createdAt) <= 60 && l.blockId);
  const avgCost = recent.reduce((a, l) => a + lotCost(ctx.root, l), 0) / Math.max(1, recent.reduce((a, l) => a + l.sqft, 0));

  const alerts = useMemo(() => {
    const out: Alert[] = [];
    for (const x of b) {
      if (x.source !== "import" && !x.eRawanna && (x.status === "godown" || x.status === "processing")) {
        out.push({ tone: "neg", text: <>Block <b>{x.no}</b> has no e-Rawanna on record. Get the copy from {party(x.supplierId)?.company ?? "the quarry"} before the stone is cut or sold.</>, go: ["unit", "yard"] });
      }
      const g = weightCheck(x);
      if (g?.flag && x.status !== "written_off") {
        out.push({ tone: "warn", text: g.flag === "short"
          ? <><b>{x.no}</b> weighed {n2(x.tonnes)} t at the gate against {n2(x.billedTonnes)} t quoted ({(-g.pct * 100).toFixed(1)}% short, over the 5% limit). Debit note to {party(x.supplierId)?.company ?? "supplier"}{ctx.costs ? `: about ${rs(-g.diff * x.rate)}` : ""}.</>
          : <><b>{x.no}</b> weighed {n2(x.tonnes)} t at the gate against {n2(x.billedTonnes)} t quoted ({(g.pct * 100).toFixed(1)}% more). Check the slip and the bill.</>, go: ["unit", "weight"] });
      }
      if (x.status === "godown" && x.receivedOn && daysSince(x.receivedOn) > 45) {
        out.push({ tone: "warn", text: <><b>{x.no}</b> ({x.variety}) has waited {daysSince(x.receivedOn)} days in {x.godown || "the godown"}.{ctx.costs ? ` ${lakh(blockCost(x))} is tied up in it.` : ""}</>, go: ["unit", "yard"] });
      }
    }
    // Records that can't be right and would skew every cost and yield figure: check and correct them.
    for (const x of b) {
      if (x.status === "written_off") continue;
      const w = x.tonnes || x.billedTonnes;
      if (w > MAX_BLOCK_T) out.push({ tone: "neg", text: <>Block <b>{x.no}</b> is entered as {n2(w)} t. No single block weighs that much: check the weight before it is costed.</>, go: ["inventory", `blocks:open:${x.id}`] });
      else if (!w && !cbm(x)) out.push({ tone: "warn", text: <>Block <b>{x.no}</b> has no weight and no size, so its cost per tonne and yield can&apos;t be worked out.</>, go: ["inventory", `blocks:open:${x.id}`] });
      if (ctx.costs && x.source !== "own_mine" && !blockCost(x)) out.push({ tone: "warn", text: <>Block <b>{x.no}</b> has no purchase value (₹0). Its slabs will show as free. Enter the rate.</>, go: ["inventory", `blocks:open:${x.id}`] });
    }
    for (const l of db.lots) {
      const n = l.slabs?.filter((y) => y.status !== "broken").length || l.pieces;
      if (n > 0 && l.sqft > 0 && l.sqft / n < 1) out.push({ tone: "warn", text: <>Lot <b>{l.lotNo}</b> has {n} slabs in {n2(l.sqft)} sq ft, under 1 sq ft a slab. Check the slab size.</>, go: ["inventory", `slabs:open:${l.id}`] });
    }
    for (const s of db.shipments) {
      const f = freeDaysLeft(s);
      if (f !== null && f <= 5) out.push({ tone: f <= 2 ? "neg" : "warn", text: <>{s.variety} from {s.country} ({s.containers.length} containers, BL {s.blNo}): {f < 0 ? `${-f} days into demurrage` : `${f} free days left at ${s.pod.split(",")[0]}`}. Push the CHA to clear.</>, go: ["purchases", "import"] });
      const m = mipCheck(s);
      if (m && !m.ok) out.push({ tone: "neg", text: <>BL {s.blNo} declares ${n0(m.value)} per {m.unit.split("/")[1]}, below the {m.floor} {m.unit} floor for marble. Customs can hold it.</>, go: ["purchases", "import"] });
    }
    for (const s of sales) {
      const p = party(s.customerId);
      if (!s.paid && p && daysSince(s.date) > p.creditDays) out.push({ tone: "warn", text: <>{p.company}: invoice {s.invoiceNo} is {daysSince(s.date) - p.creditDays} days past its {p.creditDays}-day credit. {rs(saleTotals(s, S.state, p.state).total)} due.</>, go: ["sales"] });
      for (const l of s.lines) {
        const lot = db.lots.find((x) => x.id === l.lotId);
        if (lot && l.rate < unit(lot)) out.push({ tone: "warn", text: <>Invoice {s.invoiceNo} sold {lot.variety} at {rs(l.rate)}/sq ft, below its cost of {rs2(unit(lot))}.</>, go: ["sales"] });
      }
    }
    for (const l of db.lots) if (l.available > 0 && daysSince(l.createdAt) > 90) out.push({ tone: "warn", text: <>Lot {l.lotNo} ({l.variety}, {n0(l.available)} sq ft) is {daysSince(l.createdAt)} days old. Offer it to dealers before it chips in the rack.</>, go: ["inventory", "slabs"] });
    const st = storesOf(db);
    const lowItems = st.items.filter((i) => i.minQty > 0 && onHand(st, i.id) <= i.minQty);
    if (lowItems.length) out.push({ tone: "warn", text: <>{lowItems.length === 1 ? <><b>{lowItems[0].name}</b> is</> : <><b>{lowItems.length} store items</b> are</>} at or below the reorder level{lowItems.length > 1 ? `: ${lowItems.slice(0, 3).map((x) => x.name).join(", ")}` : ""}.</>, go: ["stores"] });
    for (const o of jobsOf(db)) {
      if (o.closed) continue;
      const cust = party(o.customerId)?.company ?? "customer";
      for (const b of o.blocks) {
        if ((b.status === "in_yard" || b.status === "cut") && o.freeDays > 0 && rentDays(o, b, new Date().toISOString().slice(0, 10)) > 0) out.push({ tone: "warn", text: <>{cust}’s block <b>{b.no}</b> is past its {o.freeDays} free days at the unit{o.rentPerDay ? `: yard rent of ${rs(o.rentPerDay)} a day is running` : ""}.</>, go: ["unit", `jobwork:${o.id}`] });
        if (b.status === "cut" && b.cut && daysSince(b.cut.finishedOn) > 7 && leftOf(o, b).slabs > 0) out.push({ tone: "warn", text: <>{leftOf(o, b).slabs} slabs of {cust}’s block <b>{b.no}</b> were cut {daysSince(b.cut.finishedOn)} days ago and are still here. Ask them to collect.</>, go: ["unit", `jobwork:${o.id}`] });
      }
      const ub = unbilled(o).filter((b) => b.cut && daysSince(b.cut.finishedOn) > 3);
      if (ub.length) out.push({ tone: "warn", text: <>Job order {o.no} ({cust}): {ub.length} cut block{ub.length > 1 ? "s" : ""} not billed yet.</>, go: ["unit", `jobwork:${o.id}`] });
      for (const bl of o.bills) {
        const p = party(o.customerId);
        if (!bl.paid && p && daysSince(bl.date) > p.creditDays) out.push({ tone: "warn", text: <>{p.company}: job work bill {bl.invoiceNo} is {daysSince(bl.date) - p.creditDays} days past its {p.creditDays}-day credit. {rs(billTotals(bl, S.state, p.state || S.state).total)} due.</>, go: ["unit", "jobwork:bills"] });
      }
    }
    const late = reservations(db).filter((x) => expired(x.r));
    if (late.length) {
      const who = [...new Set(late.map((x) => party(x.r.customerId)?.company ?? "a customer"))];
      out.push({ tone: "warn", text: <>{late.reduce((a, x) => a + x.slabs.length, 0)} reserved slabs are past their date ({who.slice(0, 3).join(", ")}{who.length > 3 ? ` and ${who.length - 3} more` : ""}). Bill, extend or release them so other customers can buy.</>, go: ["inventory", "slabs:reserved"] });
    }
    for (const p of db.parties) if (p.gstin && !checkGstin(p.gstin).ok) out.push({ tone: "warn", text: <>{p.company}’s GSTIN fails the check digit. Correct it before filing GSTR-1.</>, go: ["parties", p.kind] });
    return out.sort((a, c) => (a.tone === c.tone ? 0 : a.tone === "neg" ? -1 : 1));
  }, [db]); // eslint-disable-line react-hooks/exhaustive-deps

  // Weekly series for the sparklines and the main chart (last 12 weeks, oldest first).
  const W = 12;
  const wk = (d: string) => Math.floor(daysSince(d) / 7);
  const weeks = Array.from({ length: W }, (_, i) => W - 1 - i);
  const weekLabel = (w: number) => { const d = new Date(); d.setDate(d.getDate() - w * 7 - 6); return `${d.getDate()} ${d.toLocaleString("en-IN", { month: "short" })}`; };
  const salesWk = weeks.map((w) => sales.filter((s) => wk(s.date) === w).reduce((a, s) => a + saleTaxable(s), 0));
  const tonWk = weeks.map((w) => qdb.blocks.filter((x) => x.source === "own_mine" && wk(x.date) === w).reduce((a, x) => a + (x.tonnes || x.billedTonnes), 0));
  const costWk = weeks.map((w) => db.mineCosts.filter((c) => wk(c.date) === w).reduce((a, c) => a + c.amount, 0));
  const buyWk = weeks.map((w) => b.filter((x) => x.source === "purchase" && wk(x.date) === w).reduce((a, x) => a + purchaseValue(x), 0) + db.lots.filter((l) => l.source === "purchase" && wk(l.createdAt) === w).reduce((a, l) => a + (l.buyValue ?? l.cost), 0));
  const sqftWk = weeks.map((w) => db.jobs.filter((j) => j.finishedOn && wk(j.finishedOn) === w).reduce((a, j) => a + j.sqft - j.rejectSqft, 0));

  const win = (days: number, off: number) => sales.filter((s) => { const a = daysSince(s.date); return a >= off && a < off + days; });
  const s30 = win(30, 0), sPrev = win(30, 30);
  const sales30 = s30.reduce((a, s) => a + saleTaxable(s), 0);
  const salesPrev = sPrev.reduce((a, s) => a + saleTaxable(s), 0);
  const margin30 = sales30 ? (sales30 - s30.reduce((a, s) => a + s.freight + saleCost(s, db.lots, db.blocks, unit), 0)) / (sales30 - s30.reduce((a, s) => a + s.freight, 0) || 1) : 0;
  const mPrev = mineWindow(qdb, 30, 30);
  const ch = (a: number, p: number) => { const d = p ? (a - p) / p : undefined; return d !== undefined && Math.abs(d) <= 2 ? d : undefined; };

  const C = ctx.costs;
  const M = ctx.mods;
  const xk = useMemo(() => moreKpis(db, ctx.root, qdb), [db, ctx.root, qdb]);
  const charts = useMemo(() => dashCharts(db, ctx.root, { costs: C, quarry: M.quarry && ctx.can("quarry") !== "none" }, qdb), [db, ctx.root, C, M.quarry, qdb]); // eslint-disable-line react-hooks/exhaustive-deps
  const [kinds, setKinds] = useState<Record<string, ChartKind>>({});
  useEffect(() => { setKinds(chartKinds()); }, []);
  const kindOf = (id: string) => (kinds[id] && CHART_KINDS[id]?.includes(kinds[id]) ? kinds[id] : CHART_KINDS[id]?.[0] ?? "bar");
  const pickKind = (id: string, k: ChartKind) => { saveChartKind(id, k); setKinds((x) => ({ ...x, [id]: k })); };
  const see = (a: AreaKey) => ctx.can(a) !== "none";
  const nav = navFor(M, ctx.can, ctx.perms).filter((n) => n.show).map((n) => n.key);
  const stockSqft = db.lots.reduce((a, l) => a + l.available, 0);
  const kpiAll: (KPI & { key: string; ok: boolean })[] = [
    { key: "sales", ok: see("sales"), label: "Sales, last 30 days", value: sales30, unit: "inr", delta: ch(sales30, salesPrev), goodWhen: "up", hint: ch(sales30, salesPrev) === undefined ? `${s30.length} invoices` : undefined, spark: salesWk },
    { key: "export", ok: see("sales") && db.parties.some((p) => p.intl), label: "Export sales, last 30 days", value: s30.filter((x) => party(x.customerId)?.intl).reduce((a, x) => a + saleTaxable(x), 0), unit: "inr", hint: `${s30.filter((x) => party(x.customerId)?.intl).length} export invoices` },
    { key: "margin", ok: see("sales") && C, label: "Gross margin", value: margin30, unit: "pct", hint: `${s30.length} invoices` },
    { key: "recv", ok: see("sales"), label: "To collect from customers", value: recv, unit: "inr", hint: `${rec.parties} customer${rec.parties === 1 ? "" : "s"}${rec.advances >= 1 ? ` · ${lakh(rec.advances)} advances` : ""}` },
    { key: "stockval", ok: C && (see("stock") || see("blocks")), label: "Stock value at cost", value: blockVal + slabVal, unit: "inr", hint: `Blocks ${lakh(blockVal)} · slabs ${lakh(slabVal)}` },
    { key: "stocksqft", ok: !C && see("stock"), label: "Slab stock", value: stockSqft, unit: "num", hint: "sq ft in stock" },
    { key: "yard", ok: !C && see("blocks") && hasBlocks(M), label: "Blocks in yard", value: yard.length, unit: "num", hint: `${n0(sum(yard))} t · ${transit.length} to weigh` },
    { key: "slabcost", ok: C && M.processing, label: "Slab cost per sq ft", value: avgCost, unit: "inr", hint: "Block to polished, all-in", spark: sqftWk },
    { key: "quarry", ok: C && M.quarry && see("quarry"), label: "Quarry cost per tonne", value: mm.perTonne, unit: "inr", delta: ch(mm.perTonne, mPrev.perTonne), goodWhen: "down", spark: tonWk.map((t, i) => (t ? costWk[i] / t : 0)) },
    { key: "buying", ok: C && (M.trading || M.buyBlocks), label: "Stock bought, 30 days", value: buyWk.slice(-4).reduce((a, x) => a + x, 0), unit: "inr", hint: "Blocks and slabs on supplier bills", spark: buyWk },
    { key: "collected", ok: C && see("sales"), label: "Collected, last 30 days", value: xk.collected, unit: "inr", hint: "Receipts and invoices marked received" },
    { key: "overdue", ok: C && see("sales"), label: "Past credit days", value: xk.overdue, unit: "inr", hint: "Owed by customers, late" },
    { key: "payable", ok: C && (see("blocks") || see("jobwork")), label: "You owe suppliers", value: xk.payable, unit: "inr", hint: "Suppliers, transporters and job workers" },
    { key: "avgrate", ok: see("sales") && (M.depot || M.trading || M.processing), label: "Average slab rate, 30 days", value: xk.avgRate, unit: "inr", hint: `per sq ft on ${n0(xk.soldSqft)} sq ft sold` },
    { key: "sold", ok: see("sales") && (M.depot || M.trading || M.processing), label: "Slabs sold, 30 days", value: xk.soldSqft, unit: "num", hint: "sq ft invoiced" },
    { key: "yield", ok: M.processing && see("processing") && xk.yieldSqT > 0, label: "Yield per tonne", value: xk.yieldSqT, unit: "num", hint: "sq ft of slab from a tonne of block" },
    { key: "slow", ok: (M.depot || M.trading || M.processing) && see("stock"), label: "Slow stock, over 90 days", value: xk.slowSqft, unit: "num", hint: `sq ft in ${xk.slowLots} lots` },
    { key: "atmine", ok: M.quarry && see("quarry"), label: "Blocks at the quarry", value: xk.atMine, unit: "num", hint: `${n0(xk.atMineT)} t waiting to go to the unit` },
    { key: "extracted", ok: M.quarry && see("quarry"), label: "Extracted, 30 days", value: xk.extracted30, unit: "num", hint: "tonnes", spark: tonWk },
  ];
  const kpiPick = S.dashboard?.kpis;
  // Without a saved pick: the numbers an owner looks at first, for the parts of the business they run.
  // Money first: each part of the business has its own card under "segments", so these do not repeat them.
  const DEFAULT_KPIS = ["sales", "recv", "margin", "stockval", "stocksqft", "payable", "collected", "avgrate"];
  const byKey = (key: string) => kpiAll.find((k) => k.key === key);
  const kpis = (kpiPick ? kpiPick : DEFAULT_KPIS).map(byKey).filter((k): k is (typeof kpiAll)[number] => !!k && k.ok).slice(0, kpiPick ? MAX_KPIS : 6);
  const kStyle = S.dashboard?.kpiStyle ?? "classic";

  const spendWk = weeks.map((_, i) => costWk[i] + buyWk[i]);
  const chart: ChartSpec = {
    id: "weekly", title: C ? "Sales and stock buying, last 12 weeks" : "Sales, last 12 weeks", kind: kindOf("chart"), unit: "inr", xKey: "w",
    finding: [M.quarry && `${n0(tonWk.reduce((a, x) => a + x, 0))} t came out of the quarry`, M.processing && `${n0(sqftWk.reduce((a, x) => a + x, 0))} sq ft of slab came off the saws`, `${lakh(salesWk.reduce((a, x) => a + x, 0))} invoiced`].filter(Boolean).join(", ") + " in this period.",
    data: weeks.map((w, i) => ({ w: weekLabel(w), sales: Math.round(salesWk[i]), ...(C ? { spend: Math.round(spendWk[i]) } : {}) })),
    series: [{ key: "sales", label: "Sales invoiced", tone: "accent" }, ...(C ? [{ key: "spend", label: M.quarry ? "Quarry and buying" : "Buying", tone: "faint" as const }] : [])],
  };

  // Health: simple, explainable checks an owner would ask about.
  const active = b.filter((x) => x.source !== "import" && (x.status === "godown" || x.status === "processing"));
  const open = sales.filter((s) => !s.paid);
  const lines = sales.flatMap((s) => s.lines);
  const port = db.shipments.filter((s) => freeDaysLeft(s) !== null);
  // A check with nothing to check is left out, so the score is not padded with 100s.
  // bad reads "one|many": "# block has|# blocks have".
  const chk = (on: unknown, name: string, good: number, all: number, bad: string, go: [View, string?]) => { const n = all - good; const [one, many] = bad.split("|"); return on && all ? { name, value: good / all, bad: n ? (n === 1 ? one : many).replace("#", String(n)) : "", go } : null; };
  const stockLots = db.lots.filter((l) => l.available > 0);
  const parts = [
    chk(hasBlocks(M), "Royalty papers in order", active.filter((x) => x.eRawanna).length, active.length, "# block has no e-Rawanna|# blocks have no e-Rawanna", ["unit", "yard"]),
    chk(true, "Invoices within credit days", open.filter((s) => daysSince(s.date) <= (party(s.customerId)?.creditDays ?? 30)).length, open.length, "# invoice is past its credit days|# invoices are past credit days", ["sales"]),
    chk(hasBlocks(M), "Yard blocks under 45 days", yard.filter((x) => !x.receivedOn || daysSince(x.receivedOn) <= 45).length, yard.length, "# block has waited over 45 days|# blocks have waited over 45 days", ["unit", "yard"]),
    chk(C, "Sold above cost", lines.filter((l) => { const lot = db.lots.find((x) => x.id === l.lotId); return !lot || l.rate >= unit(lot); }).length, lines.length, "# invoice line sold below cost|# invoice lines sold below cost", ["sales"]),
    chk(M.trading || M.depot || M.processing, "Slab lots under 90 days old", stockLots.filter((l) => daysSince(l.createdAt) <= 90).length, stockLots.length, "# slab lot is older than 90 days|# slab lots are older than 90 days", ["inventory", "slabs"]),
    chk(M.imports, "Containers clear of demurrage", port.filter((s) => (freeDaysLeft(s) ?? 99) > 5).length, port.length, "# shipment is near demurrage|# shipments are near demurrage", ["purchases", "import"]),
  ].filter(Boolean) as { name: string; value: number; bad: string; go: [View, string?] }[];
  const score = Math.round((parts.reduce((a, p) => a + p.value, 0) / Math.max(1, parts.length)) * 100);

  const flow = ([
    M.quarry && see("quarry") && { label: "At quarry", main: `${atMine.length}`, sub: `${n0(sum(atMine))} t`, go: ["inventory", "blocks"] },
    hasBlocks(M) && (see("blocks") || see("processing")) && { label: "In godowns", main: `${yard.length}`, sub: `${n0(sum(yard))} t · ${n2(yard.reduce((a, x) => a + cbm(x), 0))} CBM`, go: ["inventory", "blocks"] },
    M.processing && see("processing") && { label: "Processing", main: `${onSaw.length}`, sub: `${n0(sum(onSaw))} t`, go: ["inventory", "blocks"] },
    M.processing && see("processing") && { label: "Slabs at unit", main: n0(unitLots.reduce((a, l) => a + slabCount(l), 0)), sub: `${n0(unitLots.reduce((a, l) => a + l.available, 0))} sq ft`, go: ["inventory", "slabs"] },
    (M.depot || M.trading) && see("stock") && { label: "Depot", main: n0(depotLots.reduce((a, l) => a + l.available, 0)), sub: "sq ft", go: ["inventory", "slabs"] },
    see("sales") && { label: "Sold, 30 days", main: M.depot || M.trading || M.processing ? n0(soldMonth) : `${sales.filter((s) => daysSince(s.date) <= 30).length}`, sub: M.depot || M.trading || M.processing ? "sq ft" : "invoices", go: ["sales"] },
  ].filter(Boolean)) as { label: string; main: string; sub: string; go: [View, string?] }[];

  const sailing = db.shipments.filter((s) => s.dir === "import" && s.status !== "received").length;
  const h = new Date().getHours();
  const hello = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const myAlerts = alerts.filter((a) => nav.includes(a.go[0]));
  const summary = [
    hasBlocks(M) && see("blocks") && `${yard.length} block${yard.length === 1 ? "" : "s"} in godowns${M.processing && see("processing") ? `, ${onSaw.length} being processed` : ""}`,
    (M.depot || M.trading) && see("stock") && `${n0(stockSqft)} sq ft of slab in stock`,
    M.imports && see("blocks") && `${sailing} import${sailing === 1 ? "" : "s"} on the way`,
    M.jobwork && see("jobwork") && `${jobsOf(db).flatMap((o) => o.blocks).filter((b) => b.status === "in_yard" || b.status === "on_saw" || b.status === "cut").length} customer blocks in for job work`,
    see("sales") && !jobOnly(M) && `${lakh(recv)} due from customers`,
  ].filter(Boolean).join(", ");
  const T = tallyOf(db);

  const shortcuts = ([
    ctx.edit("sales") && !jobOnly(M) && ["New sale", "sales", "new"],
    M.jobwork && ctx.edit("jobwork") && ["New job order", "unit", "jobwork:new"],
    (M.buyBlocks || M.processing || M.imports) && !jobOnly(M) && ctx.edit("blocks") && ["New purchase", "purchases", "domestic:new"],
    M.imports && ctx.edit("blocks") && ["New import purchase", "purchases", "import:new"],
    M.trading && ctx.edit("stock") && ["Slabs bought", "purchases", "slabs:new"],
    M.quarry && ctx.edit("quarry") && ["Log extraction cost", "inventory", "costs"],
    M.processing && !jobOnly(M) && ctx.edit("processing") && ["Create lots", "inventory", "lots:"],
    M.stores && ctx.edit("stores") && ["Issue from store", "stores", ""],
  ].filter(Boolean)) as [string, View, string][];

  const empty = !db.blocks.length && !db.lots.length && !sales.length && !db.parties.length;
  const W_: Record<string, ReactNode> = {
    greeting: (
      <Panel className="enter flex flex-col">
        <div className="text-sm text-ink-3">{fullDate(new Date())} · {S.company}</div>
        <h2 className="mt-1 text-[1.65rem] font-semibold leading-tight tracking-tight">{hello}{ctx.me ? `, ${ctx.me.name.split(" ")[0]}` : ""}</h2>
        {empty ? (
          <p className="mt-3 max-w-[65ch] text-ink-2">Your workspace is empty. Upload your existing data with the Excel template, start adding {see("parties") ? "your customers and suppliers" : "your first entries"}{ctx.mode === "offline" ? "." : ", or load the sample company to look around."}</p>
        ) : (
          <p className="mt-3 max-w-[65ch] text-ink-2">{summary ? `${summary}.` : ""} {myAlerts.length ? `${myAlerts.length} things need you today.` : "Nothing needs you today."}</p>
        )}
        {!!shortcuts.length && (
          <div className="mt-auto flex flex-wrap gap-2 pt-6">
            {shortcuts.slice(0, 4).map(([l, v, t]) => <button key={l} onClick={() => go(v, t)} className="btn btn-quiet btn-sm">{l}</button>)}
          </div>
        )}
      </Panel>
    ),
    health: C && see("sales") && parts.length ? <HealthCard score={score} parts={parts} go={go} /> : null,
    segments: <Segments ctx={ctx} xk={xk} flow={{ atMine, yard, onSaw, unitLots, depotLots, soldMonth, sales30, recv, avgCost, mm }} />,
    kpis: kpis.length ? <KpiGrid kpis={kpis} style={kStyle} /> : null,
    tally: see("tally") && db.tally && T.show.length ? <div><h3 className="mb-3 font-medium">From Tally</h3><TallyPanel t={db.tally} show={T.show} /></div> : null,
    flow: flow.length > 1 ? (
      <div className="scroll-thin -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ol className="flex items-stretch gap-1.5" style={{ minWidth: flow.length * 124 }}>
          {flow.map((f, i) => (
            <li key={f.label} className="flex flex-1 items-stretch gap-1.5">
              <button onClick={() => go(...f.go)} className="focusable group flex-1 rounded-2xl bg-surface px-3.5 py-3 text-left transition-transform hover:-translate-y-0.5">
                <div className="text-[0.78rem] text-ink-3">{f.label}</div>
                <div className="num mt-1 text-[1.5rem] font-semibold leading-none tracking-tight">{f.main}</div>
                <div className="mt-1 text-[0.78rem] text-ink-2">{f.sub}</div>
              </button>
              {i < flow.length - 1 && <ChevronRight size={16} className="shrink-0 self-center text-ink-3" aria-hidden="true" />}
            </li>
          ))}
        </ol>
      </div>
    ) : null,
    chart: see("sales") ? (
      <Panel className="enter">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h3 className="text-[0.9rem] text-ink-2">{chart.title}</h3>
          <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs text-ink-3">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-accent" />Sales</span>
            {C && <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: "var(--data-3)" }} />{chart.series[1]?.label}</span>}
          </div>
        </div>
        <p className="mb-4 mt-1 text-[1.02rem] font-medium leading-snug">{chart.finding}</p>
        <ChartBody spec={chart} height={320} />
      </Panel>
    ) : null,
    attention: (
      <Panel className="enter">
        <h3 className="font-medium">Needs attention <span className="num ml-1 text-ink-3">{myAlerts.length}</span></h3>
        <ul className="mt-3 divide-y divide-surface-2">
          {myAlerts.slice(0, 6).map((a, i) => (
            <li key={i}>
              <button onClick={() => go(...a.go)} className="focusable group flex w-full items-start gap-3 py-2.5 text-left text-[0.88rem]">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.tone === "neg" ? "bg-neg" : "bg-warn"}`} />
                <span className="flex-1 text-ink-2 group-hover:text-ink [&_b]:font-semibold [&_b]:text-ink">{a.text}</span>
                <ArrowRight size={14} className="mt-1 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
              </button>
            </li>
          ))}
          {!myAlerts.length && <li className="py-6 text-center text-ink-3">Nothing needs you right now.</li>}
        </ul>
        {myAlerts.length > 6 && <p className="mt-2 text-xs text-ink-3">{myAlerts.length - 6} more in the sections.</p>}
      </Panel>
    ),
    trade: (M.imports || M.exports || db.parties.some((p) => p.intl)) && (see("blocks") || see("sales")) ? (
      <Panel className="enter">
        <h3 className="font-medium">Imports and exports</h3>
        <TradeReport ctx={ctx} />
      </Panel>
    ) : null,
    ...Object.fromEntries(["cashflow", "salesmix", "topcust", "recvage", "ageing", "stockmix", "quarrytrend"].map((id) => {
      const spec = charts[id];
      const ok = spec && (id === "salesmix" || id === "topcust" ? see("sales") : id === "recvage" || id === "cashflow" ? see("sales") || see("blocks") : id === "quarrytrend" ? see("quarry") : see("stock") || see("processing"));
      return [id, ok ? <ChartCard key={id} spec={{ ...spec!, kind: kindOf(id) }} /> : null];
    })),
    costbuild: C && M.processing && db.jobs.length ? (
      <Panel className="enter">
        <h3 className="font-medium">Where a sq ft of slab gets its cost</h3>
        <CostBuild ctx={ctx} />
      </Panel>
    ) : null,
  };

  const order = [...(S.dashboard?.order ?? []), ...DASH_WIDGETS.map((w) => w.key)].filter((k, i, a) => a.indexOf(k) === i && k in W_);
  // Shown at first: summary, key numbers, the business by segment, what needs attention and the main chart.
  // Everything else is one tick away in Customise; a widget added later starts hidden for companies that already customised.
  const savedOrder = S.dashboard?.order;
  const hidden = new Set(S.dashboard?.hidden ?? (savedOrder ? [] : DEFAULT_OFF));
  if (savedOrder) for (const w of DASH_WIDGETS) if (!savedOrder.includes(w.key) && DEFAULT_OFF.includes(w.key)) hidden.add(w.key);
  const visible = order.filter((k) => !hidden.has(k) && W_[k]);
  // Pair a few widgets side by side the way an owner reads them: summary with health, chart with alerts.
  // The smaller charts sit two to a row.
  const PAIRS: [string, string][] = [["greeting", "health"], ["chart", "attention"]];
  const HALF = new Set(["cashflow", "salesmix", "topcust", "recvage", "ageing", "stockmix", "quarrytrend", "trade", "costbuild"]);
  const rows: ReactNode[] = [];
  for (let i = 0; i < visible.length; i++) {
    const k = visible[i], nxt = visible[i + 1];
    const pair = PAIRS.find(([a, b2]) => (a === k && b2 === nxt) || (b2 === k && a === nxt));
    if (pair) { rows.push(<div key={k} className="grid gap-4 lg:grid-cols-3"><div className="lg:col-span-2 [&>section]:h-full">{W_[k === pair[0] ? k : nxt]}</div><div className="[&>section]:h-full">{W_[k === pair[0] ? nxt : k]}</div></div>); i++; }
    else if (HALF.has(k) && nxt && HALF.has(nxt)) { rows.push(<div key={k} className="grid gap-4 lg:grid-cols-2 [&>section]:h-full">{W_[k]}{W_[nxt]}</div>); i++; }
    else rows.push(<div key={k}>{W_[k]}</div>);
  }

  const owner = ctx.mode !== "cloud" || !!ctx.me?.isOwner;
  const fewRecords = ctx.root.blocks.length + ctx.root.sales.length + ctx.root.lots.length < 3;
  const anyRecords = ctx.root.blocks.length + ctx.root.sales.length + ctx.root.parties.length > 0;
  return (
    <div className="space-y-4">
      {ctx.edit("settings") && fewRecords && <ImportBanner ctx={ctx} />}
      {owner && fewRecords && ctx.mode !== "offline" && (
        <div className="no-print flex flex-wrap items-center gap-4 rounded-[22px] bg-accent-soft p-5">
          <div className="min-w-[240px] flex-1">
            <div className="font-semibold">New here? See every section filled in.</div>
            <p className="mt-0.5 text-[0.9rem] text-ink-2">{sure ? "Sample data replaces the few records here. Your company name and team stay." : "Load a sample stone business to try the tool, or read the step-by-step guide first."}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={() => { if (anyRecords && !sure) { setSure(true); return; } setSure(false); ctx.reset(false); ctx.say("Sample data loaded in every section", "good"); }}>{sure ? "Yes, load sample data" : "Load sample data"}</button>
            <button className="btn btn-quiet" onClick={() => go("help")}>How to use</button>
          </div>
        </div>
      )}
      <div className="no-print flex flex-wrap justify-end gap-2">
        <ThemePick ctx={ctx} />
        {ctx.edit("settings") && <button className="btn btn-quiet btn-sm" onClick={() => setCustom(true)}><SlidersHorizontal size={14} />Customise dashboard</button>}
      </div>
      {rows[0]}
      {ctx.firms.length > 1 && !ctx.firm && <FirmTable ctx={ctx} />}
      {rows.slice(1)}
      {custom && <Customise ctx={ctx} available={Object.keys(W_).filter((k) => W_[k] !== null)} kpis={kpiAll.filter((k) => k.ok)} kinds={kinds} onKind={pickKind} defaultKpis={kpis.map((k) => k.key)} onClose={() => setCustom(false)} />}
    </div>
  );
}

/** Imports and exports at a glance: import purchases, shipments still on the way, and export invoices. */
function TradeReport({ ctx }: { ctx: Ctx }) {
  const { db } = ctx;
  const sales = db.sales.filter((x) => !isInternal(x));
  const C = ctx.costs;
  const party = (id: string) => ctx.root.parties.find((p) => p.id === id);
  const fyStart = `${new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1}-04-01`;
  const imp = db.blocks.filter((b) => b.source === "import");
  const impFy = imp.filter((b) => b.date >= fyStart);
  const impBills = new Set(impFy.map((b) => b.purchaseId || b.id)).size;
  const notIn = imp.filter((b) => b.status === "godown" && !b.tonnes);
  const ships = db.shipments.filter((s) => s.dir === "import" && s.status !== "received");
  const port = ships.filter((s) => freeDaysLeft(s) !== null);
  const exp = sales.filter((s) => party(s.customerId)?.intl);
  const expFy = exp.filter((s) => s.date >= fyStart);
  const expShips = db.shipments.filter((s) => s.dir === "export" && s.status !== "received");
  const tile = (l: string, v: string, sub: string, go?: [View, string?]) => (
    <button onClick={go ? () => ctx.go(...go) : undefined} className="focusable rounded-2xl bg-surface-2/60 px-4 py-3 text-left">
      <div className="text-[0.8rem] text-ink-3">{l}</div><div className="num mt-1 text-[1.3rem] font-semibold leading-tight">{v}</div><div className="mt-0.5 text-[0.8rem] text-ink-2">{sub}</div>
    </button>
  );
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {tile("Imported this year", C ? lakh(impFy.reduce((a, b) => a + blockCost(b), 0)) : `${impFy.length} blocks`, `${impBills} bill${impBills === 1 ? "" : "s"} · ${n0(impFy.reduce((a, b) => a + (b.tonnes || b.billedTonnes), 0))} t`, ["purchases", "import"])}
      {tile("Imports not yet received", `${notIn.length + ships.length}`, `${notIn.length} blocks not weighed · ${ships.length} shipment${ships.length === 1 ? "" : "s"} on the way`, ["purchases", "import"])}
      {tile("At port", port.length ? `${port.reduce((a, s) => Math.min(a, freeDaysLeft(s)!), 99)} free days` : "—", port.length ? `${port.length} shipment${port.length > 1 ? "s" : ""} waiting to clear` : "Nothing waiting at port")}
      {tile("Exported this year", lakh(expFy.reduce((a, s) => a + saleTaxable(s), 0)), `${expFy.length} export invoices · ${expShips.length} shipment${expShips.length === 1 ? "" : "s"} sailing`, ["sales", "export"])}
    </div>
  );
}

/** Group view: the same numbers, one row per firm. */
function FirmTable({ ctx }: { ctx: Ctx }) {
  const R = ctx.root;
  const S = R.settings;
  const party = (id: string) => R.parties.find((p) => p.id === id);
  const rows = ctx.firms.map((f) => {
    const of = (x: { firmId?: string }) => firmOf(x, S) === f.id;
    const blocks = R.blocks.filter((b) => of(b) && ["at_mine", "godown", "processing"].includes(b.status));
    const lots = R.lots.filter((l) => of(l) && l.available > 0);
    const sales = R.sales.filter(of);
    const s30 = sales.filter((x) => daysSince(x.date) <= 30);
    const due = sales.filter((x) => !x.paid).reduce((a, x) => a + saleTotals(x, f.state, party(x.customerId)?.state ?? f.state).total, 0);
    const out = [...R.blocks, ...R.lots].flatMap((x) => (x.trail ?? []).filter((t) => t.from === f.id && daysSince(t.date) <= 30));
    return { f, blocks, lots, s30, due, out };
  });
  return (
    <Panel className="enter">
      <h3 className="font-medium">By firm</h3>
      <div className="scroll-thin mt-3 overflow-x-auto">
        <table className="w-full min-w-[720px] text-[0.9rem]">
          <thead><tr className="text-left text-[0.78rem] text-ink-3"><th className="py-2 font-medium">Firm</th><th className="py-2 text-right font-medium">Blocks held</th><th className="py-2 text-right font-medium">Slab stock</th><th className="py-2 text-right font-medium">Sales, 30 days</th><th className="py-2 text-right font-medium">To collect</th><th className="py-2 text-right font-medium">Sent to other firms, 30 days</th></tr></thead>
          <tbody className="num">
            {rows.map((r) => (
              <tr key={r.f.id} className="cursor-pointer border-t border-surface-2 hover:bg-surface-2/50" onClick={() => ctx.setFirm(r.f.id)}>
                <td className="py-2.5 font-sans"><div className="font-medium">{r.f.name}</div><div className="text-[0.78rem] text-ink-3">{kindLabel(r.f.kind)}</div></td>
                <td className="py-2.5 text-right">{r.blocks.length ? `${r.blocks.length} · ${n0(r.blocks.reduce((a, b) => a + (b.tonnes || b.billedTonnes), 0))} t` : "—"}</td>
                <td className="py-2.5 text-right">{r.lots.length ? `${n0(r.lots.reduce((a, l) => a + l.available, 0))} sq ft` : "—"}</td>
                <td className="py-2.5 text-right">{r.s30.length ? lakh(r.s30.reduce((a, x) => a + saleTaxable(x), 0)) : "—"}</td>
                <td className="py-2.5 text-right">{r.due ? lakh(r.due) : "—"}</td>
                <td className="py-2.5 text-right">{r.out.length ? `${r.out.length} · ${ctx.costs ? lakh(r.out.reduce((a, t) => a + t.value, 0)) : ""}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[0.8rem] text-ink-3">Click a firm to work in it. Stock moves between firms are counted once, in the firm that holds it now.</p>
    </Panel>
  );
}

function Customise({ ctx, available, kpis, kinds, onKind, defaultKpis, onClose }: { ctx: Ctx; available: string[]; kpis: { key: string; label: string }[]; kinds: Record<string, ChartKind>; onKind: (id: string, k: ChartKind) => void; defaultKpis: string[]; onClose: () => void }) {
  const S = ctx.db.settings;
  const [order, setOrder] = useState<string[]>(() => [...(S.dashboard?.order ?? []), ...DASH_WIDGETS.map((w) => w.key)].filter((k, i, a) => a.indexOf(k) === i));
  const [hidden, setHidden] = useState<Set<string>>(() => { const h = new Set(S.dashboard?.hidden ?? (S.dashboard?.order ? [] : DEFAULT_OFF)); if (S.dashboard?.order) for (const k of DEFAULT_OFF) if (!S.dashboard.order.includes(k)) h.add(k); return h; });
  const [pick, setPick] = useState<string[]>(() => (S.dashboard?.kpis ?? defaultKpis).filter((k) => kpis.some((x) => x.key === k)));
  const [theme, setTheme] = useState<string>(S.dashboard?.theme ?? "forest");
  const [kStyle, setKStyle] = useState<"classic" | "compact" | "bold">(S.dashboard?.kpiStyle ?? "classic");
  const move = (i: number, d: -1 | 1) => setOrder((o) => { const n = [...o]; const j = i + d; if (j < 0 || j >= n.length) return o; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const save = () => {
    ctx.update((db) => { db.settings.dashboard = { order, hidden: [...hidden], kpis: pick, ...(theme !== "forest" ? { theme } : {}), ...(kStyle !== "classic" ? { kpiStyle: kStyle } : {}) }; });
    if (!myTheme()) applyTheme(isTheme(theme) ? theme : null);
    ctx.say("Dashboard saved for everyone in your company", "good");
    onClose();
  };
  return (
    <Drawer open title="Customise dashboard" sub="Choose what appears on the Overview and in what order. Each person still sees only what their access allows." onClose={onClose}
      footer={<><button className="btn btn-primary" onClick={save}>Save</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button><button className="btn btn-quiet btn-sm ml-auto" onClick={() => { setOrder(DASH_WIDGETS.map((w) => w.key)); setHidden(new Set(DEFAULT_OFF)); setPick(defaultKpis); setTheme("forest"); setKStyle("classic"); }}>Reset</button></>}>
      <ul className="divide-y divide-surface-2 rounded-2xl bg-surface">
        {order.map((k, i) => {
          const w = DASH_WIDGETS.find((x) => x.key === k);
          if (!w) return null;
          const na = !available.includes(k);
          return (
            <li key={k} className="flex items-center gap-3 px-4 py-2.5">
              <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={!hidden.has(k)} onChange={(e) => setHidden((h) => { const n = new Set(h); if (e.target.checked) n.delete(k); else n.add(k); return n; })} aria-label={`Show ${w.label}`} />
              <span className="flex-1">{w.label}{na && <span className="block text-[0.78rem] text-ink-3">No data for this yet</span>}</span>
              {CHART_KINDS[k] && !hidden.has(k) && <KindPick id={k} value={(kinds[k] && CHART_KINDS[k].includes(kinds[k]) ? kinds[k] : CHART_KINDS[k][0])} onPick={onKind} />}
              <button className="btn btn-quiet btn-sm !px-2" aria-label="Move up" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp size={14} /></button>
              <button className="btn btn-quiet btn-sm !px-2" aria-label="Move down" onClick={() => move(i, 1)} disabled={i === order.length - 1}><ArrowDown size={14} /></button>
            </li>
          );
        })}
      </ul>
      <div className="mt-6 text-sm font-medium">Key numbers to show <span className="font-normal text-ink-3">(up to {MAX_KPIS}, in the order you tap them)</span></div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {kpis.map((k) => { const n = pick.indexOf(k.key); return <button key={k.key} className="chip" data-on={n >= 0} onClick={() => setPick((p) => (p.includes(k.key) ? p.filter((x) => x !== k.key) : p.length < MAX_KPIS ? [...p, k.key] : p))}>{n >= 0 && <span className="num mr-1 opacity-70">{n + 1}</span>}{k.label}</button>; })}
      </div>
      <div className="mt-6 text-sm font-medium">Card style</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {([["classic", "Classic"], ["compact", "Compact"], ["bold", "Bold first card"]] as const).map(([k, l]) => <button key={k} className="chip" data-on={kStyle === k} onClick={() => setKStyle(k)}>{l}</button>)}
      </div>
      <div className="mt-6 text-sm font-medium">Company theme</div>
      <p className="text-[0.82rem] text-ink-3">Everyone in your company sees this unless they pick their own with the Theme button.</p>
      <ThemeSwatches value={theme} onPick={(k) => { setTheme(k); if (!myTheme()) applyTheme(k); }} />
      <p className="mt-6 text-[0.84rem] text-ink-2">Figures from Tally are chosen on the Tally page.</p>
    </Drawer>
  );
}

function CostBuild({ ctx }: { ctx: Ctx }) {
  const { db } = ctx;
  const rows = useMemo(() => {
    const m: Record<string, { sqft: number; stone: number; royalty: number; freight: number; damage: number; proc: number; stores: number }> = {};
    const st = storesAlloc(ctx.root).rate;
    for (const j of db.jobs) {
      const b = db.blocks.find((x) => x.id === j.blockId);
      if (!b) continue;
      const r = (m[b.variety] ??= { sqft: 0, stone: 0, royalty: 0, freight: 0, damage: 0, proc: 0, stores: 0 });
      const good = Math.max(1, j.sqft - j.rejectSqft);
      r.sqft += good;
      r.stone += (b.source === "import" ? b.importCost : b.rate * (b.rateBasis === "cbm" ? cbm(b) : b.billedTonnes || b.tonnes));
      r.royalty += b.royalty + b.dmft;
      r.freight += b.freight + b.loading + b.otherCost;
      r.damage += b.damageAlloc;
      r.proc += j.power + j.blades + j.resin + j.netting + j.polishing + j.labour + j.other;
      r.stores += (st[j.finishedOn.slice(0, 7)] ?? 0) * good;
    }
    return Object.entries(m).map(([v, r]) => ({ v, ...r, total: (r.stone + r.royalty + r.freight + r.damage + r.proc + r.stores) / r.sqft })).sort((a, b) => b.sqft - a.sqft);
  }, [db, ctx.root]);
  const parts = [
    { k: "stone", l: "Stone", c: "var(--ink)" },
    { k: "royalty", l: "Royalty", c: "var(--warn)" },
    { k: "freight", l: "Freight", c: "var(--data-2)" },
    { k: "damage", l: "Damage", c: "var(--neg)" },
    { k: "proc", l: "Sawing & polish", c: "var(--accent)" },
    { k: "stores", l: "Stores", c: "var(--data-3)" },
  ] as const;
  return (
    <div className="mt-3">
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.78rem] text-ink-2">
        {parts.map((p) => <span key={p.k} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: p.c }} />{p.l}</span>)}
      </div>
      <ul className="space-y-3.5">
        {rows.map((r) => (
          <li key={r.v}>
            <div className="flex items-baseline justify-between text-[0.9rem]"><span className="font-medium">{r.v}</span><span className="num">{rs2(r.total)}/sq ft</span></div>
            <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${r.v} cost split`}>
              {parts.map((p) => { const v = (r as unknown as Record<string, number>)[p.k] / r.sqft; return v > 0 ? <span key={p.k} style={{ width: `${(v / r.total) * 100}%`, background: p.c }} title={`${p.l} ${rs2(v)}/sq ft`} /> : null; })}
            </div>
            <div className="num mt-1 text-[0.76rem] text-ink-3">{n0(r.sqft)} sq ft cut{r.damage > 0 ? ` · damage adds ${rs2(r.damage / r.sqft)}/sq ft` : ""}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const MAX_KPIS = 8;

/** Key number cards in the style the company picked. */
function KpiGrid({ kpis, style }: { kpis: KPI[]; style: "classic" | "compact" | "bold" }) {
  const cols = kpis.length > 6 ? "md:grid-cols-4" : "md:grid-cols-3 2xl:grid-cols-6";
  return (
    <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${style === "compact" ? "md:grid-cols-4" : cols}`}>
      {kpis.map((k, i) => <StoneKpi key={k.label} k={k} i={i} compact={style === "compact"} bold={style === "bold" && i === 0} />)}
    </div>
  );
}

function StoneKpi({ k, i, compact, bold }: { k: KPI; i: number; compact?: boolean; bold?: boolean }) {
  const good = k.delta === undefined || !k.goodWhen ? null : (k.delta >= 0) === (k.goodWhen === "up");
  return (
    <section className={`enter group flex flex-col justify-between rounded-2xl p-4 transition-transform duration-200 hover:-translate-y-0.5 sm:p-5 ${bold ? "bg-accent text-accent-ink" : "bg-surface"} ${compact ? "min-h-[96px]" : "min-h-[136px]"}`} style={{ ["--d" as string]: `${i * 50}ms` }}>
      <div className={`text-[0.84rem] leading-snug ${bold ? "opacity-85" : "text-ink-2"}`}>{k.label}</div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className={`num whitespace-nowrap font-semibold leading-none tracking-tight ${compact ? "text-[1.3rem]" : "text-[1.6rem] sm:text-[1.75rem]"}`}>{fmt(k.value, k.unit)}</div>
          {!compact && <div className={`mt-2 truncate text-xs ${bold ? "opacity-80" : "text-ink-3"}`}>
            {k.delta !== undefined && <span className={`num mr-1.5 font-medium ${bold ? "" : good === null ? "text-ink-2" : good ? "text-accent" : "text-neg"}`}>{delta(k.delta)}</span>}
            {k.hint ?? (k.delta !== undefined ? "vs previous period" : "")}
          </div>}
        </div>
        {k.spark && !compact && !bold && <Spark data={k.spark} />}
      </div>
    </section>
  );
}

/** Small switch for how a chart is drawn. */
function KindPick({ id, value, onPick }: { id: string; value: ChartKind; onPick: (id: string, k: ChartKind) => void }) {
  const ks = CHART_KINDS[id] ?? [];
  if (ks.length < 2) return null;
  return (
    <div className="no-print inline-flex rounded-full bg-surface-2 p-0.5" role="radiogroup" aria-label="Chart type">
      {ks.map((k) => <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onPick(id, k)} className={`rounded-full px-2.5 py-1 text-[0.74rem] font-medium transition-colors ${value === k ? "bg-surface text-ink shadow-sm" : "text-ink-3 hover:text-ink"}`}>{KIND_LABEL[k]}</button>)}
    </div>
  );
}

/** A chart that leads with what it shows: the takeaway in words first, the picture under it. */
function ChartCard({ spec }: { spec: ChartSpec }) {
  return (
    <Panel className="enter flex flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-[0.9rem] text-ink-2">{spec.title}</h3>
        {spec.series.length > 1 && spec.kind !== "donut" && <div className="flex items-center gap-3 text-xs text-ink-3">{spec.series.map((s) => <span key={s.key} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: s.tone === "accent" ? "var(--accent)" : "var(--data-3)" }} />{s.label}</span>)}</div>}
      </div>
      {spec.finding && <p className="mb-4 mt-1 text-[1.02rem] font-medium leading-snug">{spec.finding}</p>}
      <div className="mt-auto"><ChartBody spec={spec} height={240} /></div>
    </Panel>
  );
}

function ThemeSwatches({ value, onPick }: { value: string; onPick: (k: ThemeKey) => void }) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {THEMES.map((t) => (
        <button key={t.key} type="button" onClick={() => onPick(t.key)} aria-pressed={value === t.key} className={`focusable flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors ${value === t.key ? "border-accent bg-accent-soft" : "border-surface-2 bg-surface hover:bg-surface-2"}`}>
          <span className="relative flex h-8 w-8 shrink-0 overflow-hidden rounded-lg" aria-hidden="true">
            <span className="flex-1" style={{ background: t.swatch[0] }} /><span className="flex-1" style={{ background: t.swatch[1] }} /><span className="flex-1" style={{ background: t.swatch[2] }} />
          </span>
          <span className="min-w-0"><span className="block text-[0.86rem] font-medium">{t.label}</span><span className="block truncate text-[0.74rem] text-ink-3">{t.hint}</span></span>
          {value === t.key && <Check size={14} className="ml-auto shrink-0 text-accent" />}
        </button>
      ))}
    </div>
  );
}

/** Anyone can pick their own theme; it stays on their device. */
function ThemePick({ ctx }: { ctx: Ctx }) {
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState<ThemeKey | null>(null);
  useEffect(() => { setMine(myTheme()); }, []);
  const company = isTheme(ctx.db.settings.dashboard?.theme) ? (ctx.db.settings.dashboard!.theme as ThemeKey) : "forest";
  const pick = (k: ThemeKey | null) => { setMyTheme(k); setMine(k); applyTheme(k ?? company); };
  return (
    <>
      <button className="btn btn-quiet btn-sm" onClick={() => setOpen(true)}><Palette size={14} />Theme</button>
      {open && (
        <Drawer open title="Theme" sub="Colours for this device. Light or dark follows the moon button." onClose={() => setOpen(false)}
          footer={<><button className="btn btn-primary" onClick={() => setOpen(false)}>Done</button>{mine && <button className="btn btn-quiet" onClick={() => pick(null)}>Use the company theme</button>}</>}>
          <ThemeSwatches value={mine ?? company} onPick={(k) => pick(k)} />
          <p className="mt-4 text-[0.84rem] text-ink-3">{mine ? "Your own pick. Others in the company keep theirs." : `Following the company theme (${THEMES.find((t) => t.key === company)?.label}).`}</p>
        </Drawer>
      )}
    </>
  );
}

/** Widgets that start hidden: available in Customise, kept off the first screen to avoid noise. */
const DEFAULT_OFF = ["tally", "flow", "trade", "costbuild", "cashflow", "salesmix", "topcust", "stockmix", "quarrytrend"];

/** Health as a short list of what is off, not a wall of full bars. All clear: one line. */
function HealthCard({ score, parts, go }: { score: number; parts: { name: string; value: number; bad: string; go: [View, string?] }[]; go: (v: View, t?: string) => void }) {
  const off = parts.filter((p) => p.bad).sort((a, b) => a.value - b.value);
  const tone = score >= 85 ? "text-accent" : score >= 60 ? "text-warn" : "text-neg";
  const r = 26, c = 2 * Math.PI * r;
  return (
    <Panel className="enter flex flex-col">
      <div className="flex items-center gap-4">
        <svg width="68" height="68" viewBox="0 0 68 68" className="shrink-0" role="img" aria-label={`Health ${score} out of 100`}>
          <circle cx="34" cy="34" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="7" />
          <circle cx="34" cy="34" r={r} fill="none" stroke={score >= 85 ? "var(--accent)" : score >= 60 ? "var(--warn)" : "var(--neg)"} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} transform="rotate(-90 34 34)" />
          <text x="34" y="39" textAnchor="middle" className="num" style={{ fontSize: 16, fontWeight: 650, fill: "var(--ink)" }}>{score}</text>
        </svg>
        <div>
          <h3 className="font-medium">Business health</h3>
          <p className={`text-[0.88rem] ${tone}`}>{off.length ? `${off.length} of ${parts.length} checks need a look` : `All ${parts.length} checks are clear`}</p>
        </div>
      </div>
      {off.length > 0 ? (
        <ul className="mt-4 divide-y divide-surface-2">
          {off.map((p) => (
            <li key={p.name}>
              <button onClick={() => go(...p.go)} className="focusable group flex w-full items-center gap-3 py-2.5 text-left text-[0.88rem]">
                <span className={`h-2 w-2 shrink-0 rounded-full ${p.value < 0.6 ? "bg-neg" : "bg-warn"}`} />
                <span className="flex-1 text-ink-2 group-hover:text-ink">{p.bad}</span>
                <ArrowRight size={14} className="shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-4 text-[0.86rem] text-ink-3">{parts.map((p) => p.name).join(" · ")}</p>}
    </Panel>
  );
}

type FlowFigs = { atMine: { tonnes: number; billedTonnes: number }[]; yard: { tonnes: number; billedTonnes: number }[]; onSaw: unknown[]; unitLots: { available: number }[]; depotLots: { available: number }[]; soldMonth: number; sales30: number; recv: number; avgCost: number; mm: { perTonne: number; tonnes: number } };

/** One card per part of the business the company runs: the three numbers its owner asks about. */
function Segments({ ctx, xk, flow: f }: { ctx: Ctx; xk: ReturnType<typeof moreKpis>; flow: FlowFigs }) {
  const M = ctx.mods, C = ctx.costs;
  const see = (a: AreaKey) => ctx.can(a) !== "none";
  const t = (xs: { tonnes: number; billedTonnes: number }[]) => xs.reduce((a, x) => a + (x.tonnes || x.billedTonnes), 0);
  const cards = ([
    M.quarry && see("quarry") && { title: "Quarry", go: ["inventory", "blocks"] as [View, string], main: `${n0(f.mm.tonnes)} t`, mainL: "extracted, 30 days", rows: [[`${f.atMine.length} · ${n0(t(f.atMine))} t`, "blocks at the quarry"], ...(C ? [[rs(f.mm.perTonne), "cost per tonne"]] : [])] },
    M.processing && (see("processing") || see("blocks")) && { title: "Manufacturing unit", go: ["unit", ""] as [View, string], main: `${f.yard.length} blocks`, mainL: `${n0(t(f.yard))} t in the godown`, rows: [[`${n0(f.unitLots.reduce((a, l) => a + l.available, 0))} sq ft`, "slabs at the unit"], ...(xk.yieldSqT ? [[`${n0(xk.yieldSqT)} sq ft/t`, "yield"]] : []), ...(C && f.avgCost ? [[`${rs2(f.avgCost)}/sq ft`, "slab cost"]] : [])].slice(0, 2) },
    (M.depot || M.trading) && see("stock") && { title: "Distribution", go: ["inventory", "slabs"] as [View, string], main: `${n0(f.depotLots.reduce((a, l) => a + l.available, 0))} sq ft`, mainL: "slabs in the depot", rows: [[`${n0(f.soldMonth)} sq ft`, "sold, 30 days"], ...(xk.slowSqft ? [[`${n0(xk.slowSqft)} sq ft`, "older than 90 days"]] : [])] },
    see("sales") && { title: "Money", go: ["ledgers", "customer"] as [View, string], main: lakh(f.sales30), mainL: "sales, 30 days", rows: [[lakh(f.recv), "to collect"], ...(C && xk.payable ? [[lakh(xk.payable), "you owe suppliers"]] : [])] },
  ].filter(Boolean)) as { title: string; go: [View, string]; main: string; mainL: string; rows: string[][] }[];
  if (cards.length < 2) return null;
  return (
    <div className={`grid gap-3 sm:grid-cols-2 sm:gap-4 ${cards.length >= 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
      {cards.map((c, i) => (
        <button key={c.title} onClick={() => ctx.go(...c.go)} className="focusable enter group rounded-2xl bg-surface p-4 text-left transition-transform duration-200 hover:-translate-y-0.5 sm:p-5" style={{ ["--d" as string]: `${i * 50}ms` }}>
          <div className="flex items-center justify-between text-[0.84rem] font-medium text-ink-2">{c.title}<ArrowRight size={14} className="text-ink-3 transition-transform group-hover:translate-x-0.5" /></div>
          <div className="num mt-3 text-[1.6rem] font-semibold leading-none tracking-tight">{c.main}</div>
          <div className="mt-1 text-xs text-ink-3">{c.mainL}</div>
          <dl className="mt-4 space-y-1.5 border-t border-surface-2 pt-3 text-[0.84rem]">
            {c.rows.map(([v, l]) => <div key={l} className="flex justify-between gap-3"><dt className="text-ink-3">{l}</dt><dd className="num font-medium">{v}</dd></div>)}
          </dl>
        </button>
      ))}
    </div>
  );
}
