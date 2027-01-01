"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { openInbox } from "./Inbox";
import { lakh, n0, n2, rs } from "@/lib/stone/calc";
import { RANGES, dashFigures, isRange, type DashFigures, type Range } from "@/lib/stone/dash";
import { firmStage, quarryDb } from "@/lib/stone/flow";
import { jobOnly, jwOutOn } from "@/lib/stone/modules";
import { axisTick } from "@/lib/format";
import type { AreaKey } from "@/lib/stone/perm";
import { ledgersSet } from "@/lib/stone/perm";
import type { Ctx, View } from "./StoneApp";
import { ChevronRight, LifeBuoy } from "lucide-react";
import { Filter, usePhone } from "./ui";

export type DashAlert = { tone: "neg" | "warn"; text: ReactNode; go: [View, string?] };
type Seg = "mine" | "unit" | "dist";
type Card = { key: string; label: string; value: string; sub?: ReactNode; go?: [View, string?]; tone?: "neg" };

const RANGE_KEY = "k360-dash-range";
const pct = (d?: number) => (d === undefined || !isFinite(d) ? null : `${d >= 0 ? "+" : "−"}${Math.abs(d * 100).toFixed(1)}%`);

/**
 * The Overview: what needs you first, then the key number of each part of the business for the range picked
 * (blocks at the mine, slabs produced, sq ft to sell), revenue and profit against the range before,
 * top customers, and the stone in flight from the quarry to the depot.
 */
export default function Dashboard({ ctx, alerts, extra, actions, tools, lead, howTo }: { ctx: Ctx; alerts: DashAlert[]; extra?: ReactNode; actions?: ReactNode; tools?: ReactNode; lead?: ReactNode; /** Opens How to use; not given when the company took it out of the menu. */ howTo?: () => void }) {
  const { db, go } = ctx;
  const phone = usePhone();
  const [range, setRange] = useState<Range>("30d");
  useEffect(() => { try { const r = localStorage.getItem(RANGE_KEY); if (isRange(r)) setRange(r); } catch {} }, []);
  const pick = (r: Range) => { setRange(r); try { localStorage.setItem(RANGE_KEY, r); } catch {} };
  const qdb = useMemo(() => quarryDb(ctx.root, db, ctx.firm?.id ?? null), [ctx.root, db, ctx.firm?.id]);
  const f = useMemo(() => dashFigures(db, ctx.root, qdb, range), [db, ctx.root, qdb, range]);
  const see = (a: AreaKey) => ctx.can(a) !== "none";
  const C = ctx.costs;
  const M = ctx.mods;
  const r = RANGES.find((x) => x.key === range)!;

  // Parts of the business in this view: one firm shows its own part; the group (or a firm doing several) shows all.
  const segs: Seg[] = [
    ...(M.quarry && see("quarry") ? ["mine" as const] : []),
    ...(M.processing && (see("processing") || see("blocks")) ? ["unit" as const] : []),
    ...((M.depot || M.trading) && (see("stock") || see("sales")) ? ["dist" as const] : []),
  ];
  const own: Seg | null = ctx.firm ? (["mine", "unit", "dist"] as Seg[])[firmStage(ctx.firm)] ?? null : null;
  const segCard: Record<Seg, Card> = {
    mine: { key: "mine", label: "Mines", value: `${n0(f.mine.atMine)} block${f.mine.atMine === 1 ? "" : "s"}`, sub: <>{n0(f.mine.atMineT)} t at the quarry · {n0(f.mine.extracted)} extracted in {r.short}</>, go: ["inventory", "blocks"] },
    unit: { key: "unit", label: "Manufacturing", value: `${n0(f.unit.slabs)} slab${f.unit.slabs === 1 ? "" : "s"}`, sub: <>{n0(f.unit.slabSqft)} sq ft produced in {r.short}{pct(f.unit.slabsChange) ? <Chip d={f.unit.slabsChange!} /> : null}</>, go: ["unit", "floor"] },
    dist: { key: "dist", label: "Distribution", value: `${n0(f.dist.sqft)} sq ft`, sub: <>available to sell · {f.dist.lots} lot{f.dist.lots === 1 ? "" : "s"}{f.dist.listValue ? ` · ${lakh(f.dist.listValue)} at list` : ""}</>, go: ["inventory", "slabs"] },
  };
  const revenueCard: Card = { key: "rev", label: "Revenue", value: lakh(f.now.revenue), sub: C ? <>profit {lakh(f.now.profit)}{f.now.revenue ? ` · ${Math.round((f.now.profit / f.now.revenue) * 100)}% margin` : ""}</> : <>{f.now.invoices} invoice{f.now.invoices === 1 ? "" : "s"} in {r.short}</>, go: ["sales"] };
  const profitCard: Card = { key: "profit", label: "Gross profit", value: lakh(f.now.profit), sub: <>{f.now.revenue ? `${Math.round((f.now.profit / f.now.revenue) * 100)}% of sales` : "No sales yet"}{pct(f.profitChange) ? <Chip d={f.profitChange!} /> : null}</>, go: ["sales"] };
  const duesCard: Card = { key: "dues", label: "To collect", value: lakh(f.dues.due), sub: f.dues.overdue >= 1 ? <span className="text-neg">{lakh(f.dues.overdue)} past credit days</span> : <>{f.dues.parties} customer{f.dues.parties === 1 ? "" : "s"}</>, go: ["ledgers", "customer"] };
  const sales = see("sales");

  // A mine or unit that doesn't bill anyone itself: its own production numbers instead of empty money cards.
  const making = own === "mine" || own === "unit";
  const money = sales && (!making || f.hasSales);
  const prodCards: Card[] = own === "mine"
    ? [{ key: "ext", label: `Extracted, ${r.short}`, value: `${n0(f.mine.extractedT)} t`, sub: <>{f.mine.extracted} block{f.mine.extracted === 1 ? "" : "s"}</>, go: ["inventory", "blocks"] },
       ...(C ? [{ key: "cpt", label: "Cost per tonne", value: f.mine.perTonne ? rs(f.mine.perTonne) : "—", sub: <>{lakh(f.mine.quarryCost)} spent at the quarry</>, go: ["inventory", "pertonne"] } as Card,
                { key: "val", label: "Stock at the quarry", value: lakh(f.mine.atMineValue), sub: <>at cost, {n0(f.mine.atMineT)} t</>, go: ["inventory", "blocks"] } as Card] : [])]
    : own === "unit"
    ? [{ key: "bau", label: "Blocks at the unit", value: `${n0(f.unit.blocksAtUnit)}`, sub: <>{n0(f.unit.blocksAtUnitT)} t · {f.flight.onSaw} on the saw</>, go: ["unit", "floor"] },
       { key: "yld", label: "Yield", value: f.unit.yieldSqT ? `${n0(f.unit.yieldSqT)} sq ft/t` : "—", sub: <>slab from a tonne of block, {r.short}</>, go: ["unit", "floor"] },
       ...(C ? [{ key: "spc", label: "Slab cost", value: f.unit.slabCostSqft ? `₹${f.unit.slabCostSqft.toFixed(2)}/sq ft` : "—", sub: <>block to polished, lots cut in {r.short}</>, go: ["inventory", "slabs"] } as Card] : [])]
    : [];

  let cards: Card[];
  if (own && segs.includes(own)) cards = money ? [segCard[own], revenueCard, ...(C ? [profitCard] : []), duesCard] : [segCard[own], ...prodCards];
  else cards = [...(sales ? [revenueCard] : []), ...segs.map((s) => segCard[s]), ...(sales ? [duesCard] : [])];
  // Blocks sent out to job workers and not back yet: fills the fourth place when there is room.
  if (jwOutOn(M) && see("blocks") && cards.length < 4) {
    const out = db.blocks.filter((b) => b.jw && !b.jw.closedOn);
    const workers = new Set(out.map((b) => b.jw!.workerId)).size;
    cards.push({ key: "jw", label: "Blocks at job worker", value: `${n0(out.length)} block${out.length === 1 ? "" : "s"}`, sub: <>{out.length ? `${n0(out.reduce((a, b) => a + (b.tonnes || b.billedTonnes || 0), 0))} t with ${workers} job worker${workers === 1 ? "" : "s"}` : "None out for cutting"}</>, go: ["jobout"] });
  }
  cards = cards.slice(0, 4);

  // Money in and out, beside the headline numbers: what we owe, what came in, what we bought.
  const ledgerOn = ctx.money && see("ledgers");
  const cash: Card[] = [
    ...(ledgerOn && ctx.costs && (ledgersSet(ctx.perms) || see("blocks") || see("stores") || see("jobwork")) ? [{ key: "pay", label: "To pay", value: lakh(f.cash.payable), sub: <>suppliers, vendors, transporters, job workers</>, go: ["ledgers", "supplier"] } as Card] : []),
    ...(ledgerOn && sales ? [{ key: "got", label: `Received, ${r.short}`, value: lakh(f.cash.collected), sub: <>receipts from customers</>, go: ["ledgers", "customer"] } as Card] : []),
    ...(ctx.costs && !jobOnly(M) && (see("blocks") || see("stock") || see("stores")) ? [{ key: "buy", label: `Purchases, ${r.short}`, value: lakh(f.cash.bought), sub: <>blocks, slabs and stores, before GST</>, go: ["purchases"] } as Card] : []),
  ];

  const h = new Date().getHours();
  const hello = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";

  // On a phone: what needs you, the headline numbers, money in and out, and one chart. The rest is a tap away.
  if (phone) {
    const urgent = alerts.some((a) => a.tone === "neg");
    const [top, ...others] = cards;
    return (
      <div className="space-y-3">
        <div className="no-print flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-[0.95rem] font-medium">{hello}{ctx.me ? `, ${ctx.me.name.split(" ")[0]}` : ""}</p>
          <Filter label="Range" value={range} onChange={pick} options={RANGES.map((x) => ({ key: x.key, label: x.label }))} />
        </div>
        {alerts.length > 0 && (
          <button type="button" onClick={openInbox} className={`focusable no-print flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left text-[0.92rem] font-medium ${urgent ? "bg-neg-soft text-neg" : "bg-warn-soft text-warn"}`}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${urgent ? "bg-neg" : "bg-warn"}`} />
            <span className="flex-1">{alerts.length} thing{alerts.length === 1 ? " needs" : "s need"} you</span>
            <ChevronRight size={17} className="shrink-0" />
          </button>
        )}
        {howTo && (
          <button type="button" onClick={howTo} className="focusable no-print flex min-h-12 w-full items-center gap-3 rounded-2xl bg-surface px-4 py-2.5 text-left text-[0.92rem] font-medium">
            <LifeBuoy size={17} className="shrink-0 text-accent" />
            <span className="flex-1">How to use</span>
            <ChevronRight size={17} className="shrink-0 text-ink-3" />
          </button>
        )}
        {lead}
        {top && (
          <button data-tour="dash-cards" type="button" disabled={!top.go} onClick={top.go ? () => go(...top.go!) : undefined} className="focusable block w-full rounded-2xl bg-accent px-4 py-3.5 text-left text-accent-ink">
            <span className="block text-[0.84rem] font-medium opacity-85">{top.label}</span>
            <span className="num mt-1 block text-[1.75rem] font-semibold leading-none tracking-tight">{top.value}</span>
            {top.sub && <span className="mt-2 block text-[0.84rem] opacity-85">{top.sub}</span>}
          </button>
        )}
        {others.length > 0 && (
          <ul className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
            {[...others, ...cash].map((c) => (
              <li key={c.key}>
                <button type="button" disabled={!c.go} onClick={c.go ? () => go(...c.go!) : undefined} className="focusable flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-surface-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.92rem] font-medium">{c.label}</span>
                    {c.sub && <span className="block truncate text-[0.78rem] text-ink-3">{c.sub}</span>}
                  </span>
                  <span className="num shrink-0 text-[1.05rem] font-semibold tracking-tight">{c.value}</span>
                  <ChevronRight size={16} className="shrink-0 text-ink-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {making && own && segs.includes(own) ? <ProductionPanel f={f} kind={own as "mine" | "unit"} rangeShort={r.short} /> : money ? <RevenuePanel f={f} vs={f.sp.vs} /> : null}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[1.9rem] font-semibold leading-tight tracking-tight sm:text-[2.15rem]">{hello}{ctx.me ? `, ${ctx.me.name.split(" ")[0]}` : ""}</h2>
          <p className="mt-1 text-ink-2">
            {ctx.firm ? `${ctx.firm.name}, ` : ctx.firms.length > 1 ? "All firms, " : ""}{n0(f.liveRecords)} live records.{" "}
            {alerts.length
              ? <button type="button" onClick={openInbox} className={`no-print font-medium underline-offset-4 hover:underline ${alerts.some((a) => a.tone === "neg") ? "text-neg" : "text-warn"}`}>{alerts.length} thing{alerts.length === 1 ? " needs" : "s need"} you</button>
              : <span className="text-ink-3">Nothing needs you.</span>}
          </p>
        </div>
        <div className="shrink-0 pt-1">{tools}</div>
      </div>
      <div className="no-print -mt-1 flex flex-wrap items-center gap-2">
        {actions}
        <span className="flex items-center gap-2 sm:ml-auto"><Filter label="Range" value={range} onChange={pick} options={RANGES.map((x) => ({ key: x.key, label: x.label }))} />{extra}</span>
      </div>

      {lead}

      {cards.length > 0 && (
        <div data-tour="dash-cards" className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${cards.length >= 4 ? "xl:grid-cols-4" : cards.length === 3 ? "xl:grid-cols-3" : ""}`}>
          {cards.map((c, i) => <KeyCard key={c.key} c={c} lead={i === 0} onOpen={c.go ? () => go(...c.go!) : undefined} />)}
        </div>
      )}

      {cash.length > 0 && (
        <div className={`grid grid-cols-1 gap-3 ${cash.length >= 3 ? "sm:grid-cols-3" : cash.length === 2 ? "sm:grid-cols-2" : ""}`}>
          {cash.map((c) => (
            <button key={c.key} type="button" onClick={() => go(...c.go!)} className="focusable flex items-center gap-4 rounded-2xl bg-surface px-5 py-3.5 text-left transition-colors hover:bg-surface-2">
              <span className="min-w-0 flex-1">
                <span className="block text-[0.86rem] font-medium text-ink-2">{c.label}</span>
                {c.sub && <span className="mt-0.5 block truncate text-[0.82rem] text-ink-2">{c.sub}</span>}
              </span>
              <span className="num text-[1.35rem] font-semibold tracking-tight">{c.value}</span>
            </button>
          ))}
        </div>
      )}

      {making && own && segs.includes(own) && <ProductionPanel f={f} kind={own as "mine" | "unit"} rangeShort={r.short} />}

      {money && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <RevenuePanel f={f} vs={f.sp.vs} />
          <TopCustomers f={f} />
        </div>
      )}

      <div className={`grid gap-4 ${money ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]" : ""}`}>
        {money && <BarsPanel f={f} costs={C} />}
        <InFlight ctx={ctx} f={f} segs={own && making ? [own as Seg] : segs} rangeShort={r.short} />
      </div>
    </div>
  );
}

function Chip({ d }: { d: number }) {
  return <span className={`num ml-2 inline-flex rounded-full px-2 py-0.5 text-[0.74rem] font-medium ${d >= 0 ? "bg-accent-soft text-accent" : "bg-neg-soft text-neg"}`}>{pct(d)}</span>;
}

/** A headline number. The first one is filled with the accent colour. */
function KeyCard({ c, lead, onOpen }: { c: Card; lead: boolean; onOpen?: () => void }) {
  const base = "focusable group flex min-h-[136px] flex-col rounded-[22px] p-5 text-left transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5";
  return (
    <button type="button" onClick={onOpen} disabled={!onOpen}
      className={`${base} ${lead ? "bg-accent text-accent-ink shadow-[0_18px_40px_-18px_var(--accent)]" : "bg-surface shadow-[0_10px_30px_-22px_rgba(20,24,60,0.35)] hover:shadow-[0_16px_34px_-20px_rgba(20,24,60,0.4)]"}`}>
      <span className={`text-[0.86rem] font-medium ${lead ? "opacity-85" : "text-ink-2"}`}>{c.label}</span>
      <span className="num mt-2.5 text-[1.85rem] font-semibold leading-none tracking-tight sm:text-[2rem]">{c.value}</span>
      {c.sub && <span className={`mt-auto pt-3 text-[0.84rem] leading-snug ${lead ? "opacity-85" : "text-ink-2"}`}>{c.sub}</span>}
    </button>
  );
}

function Panel({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-surface p-4 lg:rounded-[22px] lg:p-6 lg:shadow-[0_10px_30px_-24px_rgba(20,24,60,0.35)]">
      <div className="mb-1 flex flex-wrap items-start justify-between gap-3"><h3 className="text-[1.02rem] font-semibold tracking-tight">{title}</h3>{aside}</div>
      {children}
    </section>
  );
}

function Tip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color?: string; dataKey?: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-surface px-3 py-2 text-[0.82rem] shadow-lg ring-1 ring-black/5">
      <div className="mb-1 text-ink-3">{label}</div>
      {payload.map((p, i) => <div key={i} className="num flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: p.color }} /><span className="text-ink-2">{p.name}</span><span className="ml-auto pl-3 font-medium">{p.dataKey === "sqft" ? `${n0(p.value)} sq ft` : rs(p.value)}</span></div>)}
    </div>
  );
}
const axis = { stroke: "var(--ink-3)", fontSize: 11, tickLine: false, axisLine: false } as const;

/** Revenue in the range, with the range before as a dotted line. */
function RevenuePanel({ f, vs }: { f: DashFigures; vs: string }) {
  const d = f.revenueChange;
  return (
    <Panel title="Revenue">
      <div className="flex flex-wrap items-center gap-3">
        <span className="num text-[1.4rem] font-semibold tracking-tight lg:text-[2rem]">{lakh(f.now.revenue)}</span>
        {pct(d) && <span className={`num rounded-full px-2.5 py-1 text-[0.8rem] font-medium ${d! >= 0 ? "bg-accent-soft text-accent" : "bg-neg-soft text-neg"}`}>{pct(d)} {vs}</span>}
      </div>
      <p className="mt-0.5 text-[0.84rem] text-ink-3 max-lg:hidden">Invoiced before GST, adding up over the range · {f.now.invoices} invoice{f.now.invoices === 1 ? "" : "s"} · dotted: {lakh(f.before.revenue)} {vs.replace(/^on /, "in ")}</p>
      <div className="mt-3 h-[180px] lg:mt-4 lg:h-[260px]">
        <ResponsiveContainer>
          <AreaChart data={f.series} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <defs>
              <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity={0.28} /><stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} /></linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--surface-2)" />
            <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={18} />
            <YAxis {...axis} width={52} tickFormatter={(v) => axisTick(Number(v), "inr")} />
            <Tooltip content={<Tip />} cursor={{ stroke: "var(--surface-3)" }} />
            <Area type="monotone" dataKey="revenue" name="So far" stroke="var(--accent)" strokeWidth={2.5} fill="url(#revFill)" />
            <Line type="monotone" dataKey="before" name="Range before, same point" stroke="var(--data-2)" strokeWidth={2} strokeDasharray="5 5" dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

/** The three biggest customers in the range, as rings: each ring is that customer's share of sales. */
function TopCustomers({ f }: { f: DashFigures }) {
  const share = f.top.reduce((a, t) => a + t.share, 0);
  const tones = ["var(--accent)", "color-mix(in srgb, var(--accent) 70%, var(--surface))", "color-mix(in srgb, var(--accent) 42%, var(--surface))"];
  const R = [78, 62, 46];
  return (
    <Panel title="Top customers">
      {f.top.length ? (
        <div className="mt-4 flex flex-wrap items-center gap-6">
          <div className="relative h-[180px] w-[180px] shrink-0">
            <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" aria-hidden>
              {R.map((r, i) => {
                const c = 2 * Math.PI * r;
                const s = f.top[i]?.share ?? 0;
                return <g key={r}><circle cx="90" cy="90" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="10" />{s > 0 && <circle cx="90" cy="90" r={r} fill="none" stroke={tones[i]} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${Math.max(0.02, s) * c} ${c}`} />}</g>;
              })}
            </svg>
            <div className="absolute inset-0 grid place-items-center text-center"><div><div className="num text-[1.6rem] font-semibold leading-none">{Math.round(share * 100)}%</div><div className="mt-1 text-[0.72rem] text-ink-3">of sales</div></div></div>
          </div>
          <ul className="min-w-[160px] flex-1 space-y-3">
            {f.top.map((t, i) => (
              <li key={t.name} className="flex items-center gap-2.5 text-[0.92rem]">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: tones[i] }} />
                <span className="min-w-0 flex-1 truncate">{t.name}</span>
                <span className="num text-ink-2">{Math.round(t.share * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
      ) : <p className="py-10 text-center text-ink-3">No sales in this range yet.</p>}
    </Panel>
  );
}

/** Gross profit point by point (or sq ft sold, for people who don't see costs). */
function BarsPanel({ f, costs }: { f: DashFigures; costs: boolean }) {
  const key = costs ? "profit" : "sqft";
  const total = costs ? lakh(f.now.profit) : `${n0(f.now.sqft)} sq ft`;
  return (
    <Panel title={costs ? "Gross profit" : "Slabs sold"} aside={<span className="num text-[0.9rem] text-ink-2">{total}</span>}>
      <p className="text-[0.84rem] text-ink-3">{costs ? "Sales less the cost of the stone sold and freight" : "Square feet invoiced"}</p>
      <div className="mt-4 h-[220px]">
        <ResponsiveContainer>
          <BarChart data={f.series} margin={{ top: 8, right: 4, bottom: 0, left: -8 }}>
            <CartesianGrid vertical={false} stroke="var(--surface-2)" />
            <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={18} />
            <YAxis {...axis} width={52} tickFormatter={(v) => (costs ? axisTick(Number(v), "inr") : axisTick(Number(v), "num"))} />
            <Tooltip content={<Tip />} cursor={{ fill: "var(--surface-2)", opacity: 0.6 }} />
            <Bar dataKey={key} name={costs ? "Gross profit" : "Sq ft sold"} fill="var(--accent)" radius={[6, 6, 0, 0]} maxBarSize={44} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

/** What the mine extracted, or the unit cut, point by point over the range. */
function ProductionPanel({ f, kind, rangeShort }: { f: DashFigures; kind: "mine" | "unit"; rangeShort: string }) {
  const mine = kind === "mine";
  const key = mine ? "tonnes" : "cut";
  return (
    <Panel title={mine ? "Extraction" : "Slabs produced"} aside={<span className="num text-[0.9rem] text-ink-2">{mine ? `${n0(f.mine.extractedT)} t` : `${n0(f.unit.slabSqft)} sq ft`} in {rangeShort}</span>}>
      <p className="text-[0.84rem] text-ink-3">{mine ? "Tonnes of block out of the quarry, including blocks already sent to the unit" : "Good slab off the saws, in sq ft"}</p>
      <div className="mt-3 h-[180px] lg:mt-4 lg:h-[240px]">
        <ResponsiveContainer>
          <AreaChart data={f.series} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <defs><linearGradient id="prodFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity={0.28} /><stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} /></linearGradient></defs>
            <CartesianGrid vertical={false} stroke="var(--surface-2)" />
            <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={18} />
            <YAxis {...axis} width={44} tickFormatter={(v) => axisTick(Number(v), "num")} />
            <Tooltip cursor={{ stroke: "var(--surface-3)" }} content={({ active, payload, label }) => active && payload?.length ? <div className="rounded-xl bg-surface px-3 py-2 text-[0.82rem] shadow-lg ring-1 ring-black/5"><div className="text-ink-3">{label}</div><div className="num font-medium">{n0(Number(payload[0].value))} {mine ? "t" : "sq ft"}</div></div> : null} />
            <Area type="monotone" dataKey={key} name={mine ? "Tonnes" : "Sq ft"} stroke="var(--accent)" strokeWidth={2.5} fill="url(#prodFill)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

/** Stone in flight, in the order it moves: quarry → unit → saw → slabs → depot → sold. */
function InFlight({ ctx, f, segs, rangeShort }: { ctx: Ctx; f: DashFigures; segs: Seg[]; rangeShort: string }) {
  const x = f.flight;
  const steps = ([
    segs.includes("mine") && { n: n0(x.atMine), l: "At the mine", go: ["inventory", "blocks"] },
    (segs.includes("unit") || x.transit > 0) && { n: n0(x.transit), l: "On the way", go: ["unit", "floor"] },
    segs.includes("unit") && { n: n0(x.atUnit), l: "At the unit", go: ["unit", "floor"] },
    segs.includes("unit") && { n: n0(x.onSaw), l: "On the saw", go: ["unit", "floor"] },
    segs.includes("unit") && { n: n0(x.unitSqft), l: "Sq ft at unit", go: ["inventory", "slabs"] },
    segs.includes("dist") && x.distBlocks > 0 && { n: n0(x.distBlocks), l: "Blocks in depot", go: ["inventory", "blocks"] },
    segs.includes("dist") && { n: n0(x.distSqft), l: "Sq ft in depot", go: ["inventory", "slabs"] },
    ctx.can("sales") !== "none" && f.hasSales && { n: n0(x.soldSqft), l: `Sq ft sold, ${rangeShort}`, go: ["sales"] },
  ].filter(Boolean)) as { n: string; l: string; go: [View, string?] }[];
  return (
    <Panel title="Work in flight">
      <p className="text-[0.84rem] text-ink-3">Blocks and slabs at each step, right now</p>
      <ol className="mt-5 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7">
        {steps.map((s) => (
          <li key={s.l}>
            <button onClick={() => ctx.go(...s.go)} className="focusable w-full rounded-xl px-1 py-1 text-center transition-colors hover:bg-surface-2">
              <div className="num text-[1.7rem] font-semibold leading-none tracking-tight">{s.n}</div>
              <div className="mt-2 text-[0.8rem] text-ink-3">{s.l}</div>
            </button>
          </li>
        ))}
      </ol>
      {!steps.length && <p className="py-6 text-center text-ink-3">Nothing in flight.</p>}
      {f.mine.perTonne > 0 && ctx.costs && segs.includes("mine") && <p className="mt-5 border-t border-surface-2 pt-3 text-[0.82rem] text-ink-3">Quarry: {n2(f.mine.extractedT)} t extracted at {rs(f.mine.perTonne)}/t{f.unit.yieldSqT ? ` · Unit yield ${n0(f.unit.yieldSqT)} sq ft/t` : ""}</p>}
    </Panel>
  );
}
