"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, Palette, ReceiptText, ShoppingCart } from "lucide-react";
import { blockCost, checkGstin, daysSince, freeDaysLeft, lakh, mipCheck, n0, n2, rs, rs2, weightCheck } from "@/lib/stone/calc";
import { billTotals, jobsOf, leftOf, rentDays, unbilled } from "@/lib/stone/jobwork";
import { lotUnit } from "@/lib/stone/costing";
import { onHand, storesOf } from "@/lib/stone/stores";
import { expired, reservations } from "@/lib/stone/reserve";
import { MAX_BLOCK_T } from "@/lib/stone/required";
import { saleTotals, cbm, isInternal } from "@/lib/stone/calc";
import { THEMES, applyTheme, isTheme, myTheme, setMyTheme, type ThemeKey, DEFAULT_THEME } from "@/lib/stone/themes";
import { ImportButtons } from "./ImportData";
import { EmailUpdates } from "./Reminders";
import { WhatsAppUpdates } from "./WhatsApp";
import { navFor, withMenu, type Ctx, type View } from "./StoneApp";
import { jobOnly, jwOutOn } from "@/lib/stone/modules";
import { Drawer } from "./ui";
import Dashboard from "./Dashboard";

type Alert = { tone: "neg" | "warn"; text: ReactNode; go: [View, string?] };

/** Everything that needs someone's attention, worst first, limited to the sections this person can open. */
export function useAlerts(ctx: Ctx): Alert[] {
  const { db } = ctx;
  const sales = db.sales.filter((x) => !isInternal(x)); // challans to our own unit move stock, they are not sales
  const S = db.settings;
  const b = db.blocks;
  const party = (id: string) => db.parties.find((p) => p.id === id);
  const unit = (l: (typeof db.lots)[number]) => lotUnit(ctx.root, l);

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

  const nav = navFor(ctx.mods, ctx.can, ctx.perms).filter((n) => n.show).map((n) => n.key);
  return alerts.filter((a) => nav.includes(a.go[0]));
}

export default function Overview({ ctx, tools }: { ctx: Ctx; tools?: ReactNode }) {
  const { db, go } = ctx;
  const S = db.settings;
  const [sure, setSure] = useState(false);
  const myAlerts = useAlerts(ctx);
  // Shortcuts to the two forms used most: a new purchase and a new sale.
  const menu = withMenu(navFor(ctx.mods, ctx.can, ctx.perms), S.hiddenNav).filter((n) => n.show).map((n) => n.key);
  const M = ctx.mods;
  const buyBlocks = ctx.edit("blocks") && !jobOnly(M) && (M.buyBlocks || M.imports || M.processing || jwOutOn(M));
  const buySlabs = ctx.edit("stock") && !jobOnly(M) && (M.trading || M.depot);
  const shortcuts = (
    <>
      {menu.includes("purchases") && (buyBlocks || buySlabs) && <button className="btn btn-quiet btn-sm" onClick={() => go("purchases", buyBlocks ? "domestic:new" : "slabs:new")}><ShoppingCart size={14} />New purchase</button>}
      {menu.includes("sales") && ctx.edit("sales") && <button className="btn btn-primary btn-sm" onClick={() => go("sales", "new")}><ReceiptText size={14} />New sale</button>}
    </>
  );
  const owner = ctx.mode !== "cloud" || !!ctx.me?.isOwner;
  const fewRecords = ctx.root.blocks.length + ctx.root.sales.length + ctx.root.lots.length < 3;
  const anyRecords = ctx.root.blocks.length + ctx.root.sales.length + ctx.root.parties.length > 0;
  // "Bring in your existing data" sits on the dashboard for the first 30 days, then only in Settings → Your data.
  const started = ctx.root.settings.startedOn;
  useEffect(() => {
    if (started || ctx.mode === "demo" || !ctx.edit("settings")) return;
    const day = (ctx.mode === "cloud" && ctx.me?.isOwner && ctx.me.createdAt ? ctx.me.createdAt : new Date().toISOString()).slice(0, 10);
    ctx.update((d) => { d.settings.startedOn ??= day; });
  }, [started]); // eslint-disable-line react-hooks/exhaustive-deps
  const importBanner = ctx.edit("settings") && (ctx.mode === "demo" ? fewRecords : !started || daysSince(started) <= 30);
  return (
    <div className="space-y-4">
      <Dashboard ctx={ctx} alerts={myAlerts} actions={shortcuts} extra={<><WhatsAppUpdates ctx={ctx} /><EmailUpdates ctx={ctx} /><ThemePick ctx={ctx} /></>} tools={tools}
        lead={fewRecords && (importBanner || (owner && ctx.mode !== "offline")) ? (
          // A new company: one quiet line with the first steps. After that they live under the bell, then Settings.
          <div className="no-print flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-surface px-4 py-3 text-[0.9rem]">
            <span className="min-w-[220px] flex-1 text-ink-2"><b className="font-semibold text-ink">Start with your own data</b>, or try the tool on a sample stone business first.</span>
            <span className="flex flex-wrap gap-2">
              {importBanner && <ImportButtons ctx={ctx} />}
              {owner && ctx.mode !== "offline" && <button className="btn btn-quiet btn-sm" onClick={() => { if (anyRecords && !sure) { setSure(true); return; } setSure(false); ctx.reset(false); ctx.say("Sample data loaded in every section", "good"); }}>{sure ? "Yes, replace with sample data" : "Load sample data"}</button>}
              <button className="btn btn-quiet btn-sm" onClick={() => go("help")}>How to use</button>
            </span>
          </div>
        ) : null} />
    </div>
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
  const company = isTheme(ctx.db.settings.dashboard?.theme) ? (ctx.db.settings.dashboard!.theme as ThemeKey) : DEFAULT_THEME;
  const pick = (k: ThemeKey | null) => { setMyTheme(k); setMine(k); applyTheme(k ?? company); };
  return (
    <>
      <button className="btn btn-quiet btn-sm !px-2.5" onClick={() => setOpen(true)} aria-label="Theme" title="Theme"><Palette size={15} /></button>
      {open && (
        <Drawer open title="Theme" sub="Colours for this device. Light or dark follows the moon button." onClose={() => setOpen(false)}
          footer={<><button className="btn btn-primary" onClick={() => setOpen(false)}>Done</button>{mine && <button className="btn btn-quiet" onClick={() => pick(null)}>Use the company theme</button>}</>}>
          <ThemeSwatches value={mine ?? company} onPick={(k) => pick(k)} />
          <p className="mt-4 text-[0.84rem] text-ink-3">{mine ? "Your own pick. Others in the company keep theirs." : `Following the company theme (${THEMES.find((t) => t.key === company)?.label}).`}</p>
          {ctx.edit("settings") && mine && mine !== company && (
            <button className="btn btn-quiet btn-sm mt-3" onClick={() => { const k = mine; ctx.update((d) => { d.settings.dashboard = { hidden: [], order: [], ...(d.settings.dashboard ?? {}), theme: k }; }); setMyTheme(null); setMine(null); ctx.say(`${THEMES.find((t) => t.key === k)?.label} is now the company theme`, "good"); }}>
              Make {THEMES.find((t) => t.key === mine)?.label} the company theme
            </button>
          )}
        </Drawer>
      )}
    </>
  );
}

