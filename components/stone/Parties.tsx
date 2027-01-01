"use client";
import { useEffect, useMemo, useState } from "react";
import { HandCoins, Phone, Plus, Trash2 } from "lucide-react";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { STATES, STATE_LIST, checkGstin, lakh, n0, rs , moneyShown } from "@/lib/stone/calc";
import { storesOf } from "@/lib/stone/stores";
import { ledgerKindOf, ledgerOf } from "@/lib/stone/ledger";
import { blocksAt, factoryInUse, factoryOf, linkBlocks, unlisted } from "@/lib/stone/factories";
import { sectionAccess } from "@/lib/stone/perm";
import { emptyParty } from "@/lib/stone/seed";
import type { Party, PartyKind, StoneDB } from "@/lib/stone/types";
import type { Ctx } from "./StoneApp";
import { ImportMaster } from "./ImportData";
import { PaymentForm, canPay } from "./Ledgers";
import { Area, Badge, Drawer, F, Grid, NumIn, Section, Sel, Seg, Table, TextIn, setUrlTab, type Col, Filter, DelButton } from "./ui";

const COUNTRIES = ["United Arab Emirates", "Saudi Arabia", "Qatar", "Oman", "Kuwait", "Bahrain", "Nepal", "Bangladesh", "Sri Lanka", "Maldives", "Mauritius", "United States", "United Kingdom", "Australia", "Canada", "Singapore", "Malaysia", "Vietnam", "Italy", "Turkey", "Greece", "Spain", "Egypt", "Kenya", "South Africa", "Brazil", "Portugal", "Iran", "China"];
const LABEL: Record<PartyKind, string> = { customer: "Customers", supplier: "Suppliers", vendor: "Vendors", transporter: "Transporters", quality: "Quality", mine: "Mines", godown: "Godowns", factory: "Factories", jobworker: "Job workers" };
const ONE: Record<PartyKind, string> = { customer: "customer", supplier: "supplier", vendor: "vendor", transporter: "transporter", quality: "quality", mine: "mine", godown: "godown", factory: "factory", jobworker: "job worker" };
const HINT: Record<PartyKind, string> = {
  customer: "Everyone you sell to, in India and abroad.",
  supplier: "Who you buy blocks from. Mark each one Domestic or Import; purchases follow it.",
  vendor: "Everyone else you buy from: store items, diesel, machines on hire, wire, spares, services.",
  transporter: "Every transporter, inward and outward.",
  quality: "Stone qualities you buy, cut and sell. Purchases pick from this list.",
  mine: "Your own quarries. Extracted blocks and extraction costs are entered against each one.",
  godown: "Where your blocks are kept. Every purchase puts its blocks in one of these.",
  factory: "Factories where your blocks are placed. Pick one on a block; what you owe each is under Ledgers → Factories.",
  jobworker: "Outside units that cut your blocks into slabs. Their usual rate fills in when you send blocks.",
};
const STONES = ["marble", "granite", "sandstone", "quartzite", "onyx", "other"] as const;

/** Where a master record is used, so it is not deleted while records point to it. */
function usedBy(db: StoneDB, p: Party) {
  const n = p.company.trim().toLowerCase();
  if (p.kind === "quality") return db.blocks.some((b) => b.variety.toLowerCase() === n) || db.lots.some((l) => l.variety.toLowerCase() === n);
  if (p.kind === "mine") return db.blocks.some((b) => b.mine.toLowerCase() === n) || db.mineCosts.some((c) => c.mine.toLowerCase() === n);
  if (p.kind === "godown") return db.blocks.some((b) => b.status === "godown" && (b.godown ?? "").toLowerCase() === n);
  if ((db.payments ?? []).some((x) => x.partyId === p.id)) return true;
  if (p.kind === "factory") return factoryInUse(db, p);
  const st = storesOf(db);
  return db.sales.some((s) => s.customerId === p.id || s.transporterId === p.id) || db.blocks.some((b) => b.supplierId === p.id || b.transporterId === p.id) || db.lots.some((l) => l.supplierId === p.id)
    || (db.jobwork ?? []).some((o) => o.customerId === p.id || o.dispatches.some((d) => d.transporterId === p.id))
    || db.blocks.some((b) => b.jw?.workerId === p.id)
    || st.items.some((i) => i.vendorId === p.id) || st.moves.some((m) => m.supplierId === p.id) || db.mineCosts.some((c) => c.vendorId === p.id);
}

/** Block nos. tied to each master record, so a master list can be searched by block no. */
function blockNos(db: StoneDB): Map<string, string> {
  const m = new Map<string, Set<string>>();
  const add = (k: string | undefined, no: string | undefined) => { if (!k || !no) return; if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(no); };
  const name = (s?: string) => (s ? `n:${s.trim().toLowerCase()}` : undefined);
  const byId = new Map(db.blocks.map((b) => [b.id, b.no]));
  for (const b of db.blocks) {
    add(b.supplierId, b.no); add(b.transporterId, b.no); add(b.jw?.workerId, b.no);
    add(name(b.variety), b.no); add(name(b.mine), b.no); add(name(b.godown), b.no); add(factoryOf(db, b)?.id, b.no);
  }
  for (const s of db.sales) for (const l of s.lines) {
    const no = l.blockId ? byId.get(l.blockId) : byId.get(db.lots.find((x) => x.id === l.lotId)?.blockId ?? "");
    add(s.customerId, no); add(s.transporterId, no);
  }
  for (const o of db.jobwork ?? []) for (const b of o.blocks) add(o.customerId, b.no);
  return new Map([...m].map(([k, v]) => [k, [...v].join(" ")]));
}

export default function Parties({ ctx, kind }: { ctx: Ctx; kind: PartyKind }) {
  const { db, update } = ctx;
  const nos = useMemo(() => blockNos(db), [db]);
  const noOf = (p: Party) => `${nos.get(p.id) ?? ""} ${nos.get(`n:${p.company.trim().toLowerCase()}`) ?? ""}`;
  const lk = ledgerKindOf(kind);
  const money = !!lk && canPay(ctx, lk);
  const [pay, setPay] = useState<Party | null>(null);
  const [form, setForm] = useState<Party | null>(() => { const [, act, id] = ctx.sub.split(":"); return act === "open" ? db.parties.find((p) => p.id === id && p.kind === kind) ?? null : null; });
  useEffect(() => { if (ctx.sub.includes(":open:")) setUrlTab(kind); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [where, setWhere] = useState<"all" | "india" | "intl">("all");
  const can = ctx.edit("parties");
  const ofKind = db.parties.filter((p) => p.kind === kind);
  const twoWay = kind === "customer" || kind === "supplier";
  const rows = ofKind.filter((p) => !twoWay || where === "all" || (where === "intl") === !!p.intl);
  // Same figures as Ledgers: invoices and job work bills, less receipts and advances.
  const custLedger = useMemo(() => new Map(kind === "customer" ? db.parties.filter((p) => p.kind === "customer").map((p) => [p.id, ledgerOf(db, p, "customer")]) : []), [db, kind]);
  const due = (p: Party) => Math.max(0, Math.round(custLedger.get(p.id)?.balance ?? 0));
  const late = (p: Party) => (custLedger.get(p.id)?.overdue ?? 0) >= 1;
  const bought = (p: Party) => db.blocks.filter((b) => b.supplierId === p.id).length;
  const st = storesOf(db);
  const supplies = (p: Party) => st.items.filter((i) => i.vendorId === p.id).length + db.mineCosts.filter((c) => c.vendorId === p.id).length;
  const wa = (n: string) => `https://wa.me/${n.replace(/\D/g, "").replace(/^(?!91)(\d{10})$/, "91$1")}`;
  const intlWord = kind === "supplier" ? "Import" : "International";
  const indiaWord = kind === "supplier" ? "Domestic" : "Indian";

  const contact: Col<Party> = { key: "a", label: "", render: (p) => (
    <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
      {p.phone && <a className="btn btn-quiet btn-sm !px-2" href={`tel:${p.phone}`} aria-label={`Call ${p.company}`}><Phone size={14} /></a>}
      {(p.whatsapp || p.phone) && <a className="btn btn-quiet btn-sm !px-2" href={wa(p.whatsapp || p.phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${p.company}`}><WhatsAppIcon size={15} brand /></a>}
      {money && !p.ownFirm && <button className="btn btn-quiet btn-sm whitespace-nowrap" onClick={() => setPay(p)}><HandCoins size={13} />{kind === "customer" ? "Receipt" : "Pay"}</button>}
    </div>
  ) };

  const cols: Col<Party>[] = kind === "quality" ? [
    { key: "c", label: "Quality", render: (p) => <span className="font-medium">{p.company}</span>, sort: (p) => p.company },
    { key: "s", label: "Stone", render: (p) => (p.stoneType ? p.stoneType[0].toUpperCase() + p.stoneType.slice(1) : "—") },
    { key: "b", label: "Blocks", align: "right", render: (p) => String(db.blocks.filter((b) => b.variety === p.company).length) },
    { key: "l", label: "Slabs in stock", align: "right", render: (p) => `${n0(db.lots.filter((l) => l.variety === p.company).reduce((a, l) => a + l.available, 0))} sq ft` },
    { key: "n", label: "Notes", render: (p) => <span className="text-ink-2">{p.notes}</span> },
  ] : kind === "godown" ? [
    { key: "c", label: "Godown", render: (p) => <span className="font-medium">{p.company}</span>, sort: (p) => p.company },
    { key: "a", label: "Address", render: (p) => [p.billing, p.city].filter(Boolean).join(", ") || <span className="text-ink-3">—</span> },
    { key: "b", label: "Blocks in it", align: "right", render: (p) => { const bs = db.blocks.filter((b) => b.status === "godown" && b.godown === p.company); return `${bs.length} · ${n0(bs.reduce((a, b) => a + (b.tonnes || b.billedTonnes), 0))} t`; } },
    { key: "n", label: "Notes", render: (p) => <span className="text-ink-2">{p.notes}</span> },
  ] : kind === "mine" ? [
    { key: "c", label: "Mine", render: (p) => <span className="font-medium">{p.company}</span>, sort: (p) => p.company },
    { key: "ls", label: "Lease / licence no.", render: (p) => p.leaseNo || <span className="text-ink-3">—</span> },
    { key: "l", label: "Place", render: (p) => p.city || <span className="text-ink-3">—</span> },
    { key: "b", label: "Blocks extracted", align: "right", render: (p) => String(db.blocks.filter((b) => b.source === "own_mine" && b.mine === p.company).length) },
  ] : [
    { key: "c", label: "Company", render: (p) => <div><div className="font-medium">{p.company}</div><div className="text-[0.8rem] text-ink-3">{p.name}{p.contact && p.contact !== p.name ? ` · ${p.contact}` : ""}</div></div>, sort: (p) => p.company },
    { key: "l", label: "Place", render: (p) => <div><div>{p.city}</div><div className="text-[0.8rem] text-ink-3">{p.intl ? <>{p.country} <span className="ml-1 rounded-full bg-surface-2 px-1.5 py-0.5 text-[0.7rem] font-medium text-ink-2">{intlWord}</span></> : STATES[p.state] ?? ""}</div></div>, sort: (p) => `${p.intl ? p.country : ""} ${p.city}` },
    { key: "g", label: "GSTIN", render: (p) => { if (p.intl) return <span className="text-ink-3">{p.pan ? `Tax no. ${p.pan}` : "Outside India"}</span>; if (!p.gstin) return <span className="text-ink-3">{kind === "transporter" ? "—" : "Unregistered"}</span>; const g = checkGstin(p.gstin); return <div><div className="num">{p.gstin}</div>{!g.ok && <Badge tone="neg">Check digit wrong</Badge>}</div>; } },
    ...(kind === "customer" ? [
      { key: "cr", label: "Credit", align: "right" as const, render: (p: Party) => <div><div>{p.creditDays} days</div><div className="text-[0.8rem] text-ink-3">{p.creditLimit ? `limit ${lakh(p.creditLimit)}` : ""}</div></div> },
      { key: "d", label: "To collect", align: "right" as const, render: (p: Party) => { const d = due(p); return d ? <span className={`whitespace-nowrap ${late(p) ? "text-neg" : ""}`}>{lakh(d)}</span> : <span className="text-ink-3">—</span>; }, sort: (p: Party) => due(p) },
    ] : kind === "supplier" ? [
      { key: "m", label: "Mines", render: (p: Party) => (p.intl ? <span className="text-ink-3">—</span> : p.mines?.length ? <span>{p.mines.join(", ")}</span> : <span className="text-ink-3">Not set</span>) },
      { key: "b", label: "Blocks bought", align: "right" as const, render: (p: Party) => String(bought(p)), sort: (p: Party) => bought(p) },
    ] : kind === "factory" ? [
      { key: "b", label: "Blocks there", align: "right" as const, render: (p: Party) => { const bs = blocksAt(db, p); return bs.length ? `${bs.length} · ${n0(bs.reduce((a, b) => a + (b.tonnes || b.billedTonnes), 0))} t` : <span className="text-ink-3">—</span>; }, sort: (p: Party) => blocksAt(db, p).length },
      ...(money ? [{ key: "o", label: "You owe", align: "right" as const, render: (p: Party) => { const n = ledgerOf(db, p, "factory").balance; return Math.abs(n) < 1 ? <span className="text-ink-3">—</span> : n < 0 ? `${rs(-n)} advance` : rs(n); }, sort: (p: Party) => ledgerOf(db, p, "factory").balance }] : []),
    ] : kind === "jobworker" ? [
      { key: "r", label: "Usual rate", align: "right" as const, render: (p: Party) => (p.jwRate ? `${rs(p.jwRate)} ${p.jwBasis === "tonne" ? "per tonne" : p.jwBasis === "lump" ? "per block" : "per sq ft"}` : <span className="text-ink-3">—</span>) },
      { key: "o", label: "Blocks with them", align: "right" as const, render: (p: Party) => { const n = db.blocks.filter((b) => b.jw?.workerId === p.id && !b.jw.closedOn).length; return n ? String(n) : <span className="text-ink-3">—</span>; } },
    ] : kind === "vendor" ? [
      { key: "s", label: "Supplies", align: "right" as const, render: (p: Party) => { const n = supplies(p); return n ? String(n) : <span className="text-ink-3">—</span>; } },
    ] : []),
    contact,
  ];

  return (
    <div>
      <p className="-mt-3 mb-5 text-ink-2 max-lg:hidden">{HINT[kind]}</p>
      <div className="flex flex-wrap items-center gap-3">
        {twoWay && <Filter label="Show" value={where} onChange={setWhere} options={[{ key: "all", label: "All", count: ofKind.length }, { key: "india", label: indiaWord, count: ofKind.filter((p) => !p.intl).length }, { key: "intl", label: intlWord, count: ofKind.filter((p) => p.intl).length }]} />}
        {can && <div className="ml-auto flex flex-wrap gap-2"><span className="contents max-lg:hidden"><ImportMaster ctx={ctx} kind={kind} label={LABEL[kind]} /></span><button data-tour="add" className="btn btn-primary btn-sm" onClick={() => setForm({ ...emptyParty(kind), ...(where === "intl" && twoWay ? { intl: true, state: "96", country: "" } : {}), ...(kind === "quality" ? { stoneType: "marble" as const } : {}) })}><Plus size={15} />Add {where === "intl" && twoWay ? `${intlWord.toLowerCase()} ${ONE[kind]}` : ONE[kind]}</button></div>}
      </div>
      <div className="mt-4"><Table card={kind === "quality" || kind === "godown" || kind === "mine" ? { title: "c", side: "b", facts: ["l"] } : { title: "c", side: kind === "customer" ? "d" : "b", facts: ["l"], foot: "a" }} rows={rows} cols={cols} onRow={setForm} edit={can ? setForm : undefined} find={`Search name, city, GSTIN or block no.`} search={(p) => `${p.company} ${p.name} ${p.city} ${p.country ?? ""} ${p.gstin} ${p.phone} ${(p.mines ?? []).join(" ")} ${noOf(p)}`} del={ctx.admin ? { name: (p) => p.company || p.name || `this ${ONE[kind]}`, why: (p) => usedBy(ctx.root, p) ? "This is on entries (bills, invoices, payments or blocks). Delete those first." : null, onYes: (p) => { update((d) => { d.parties = d.parties.filter((x) => x.id !== p.id); }); ctx.say(`${p.company || p.name || ONE[kind]} deleted`, "good"); } } : undefined} empty={`No ${LABEL[kind].toLowerCase()} yet.`} /></div>
      {pay && lk && <PaymentForm ctx={ctx} party={pay} kind={lk} entry="payment" onClose={() => setPay(null)} />}
      {kind === "factory" && can && unlisted(ctx.root).length > 0 && (
        <div className="mt-4 rounded-2xl bg-surface px-4 py-3 text-[0.9rem]">
          <p className="text-ink-2">These factory names are on blocks but not in Masters yet. Add their details to keep a ledger for them.</p>
          <div className="mt-2 flex flex-wrap gap-2">{unlisted(ctx.root).map((x) => <button key={x.name} type="button" className="btn btn-quiet btn-sm" onClick={() => setForm({ ...emptyParty("factory"), company: x.name, state: ctx.root.settings.state })}><Plus size={14} /><span className="notranslate">{x.name}</span><span className="font-normal text-ink-3">{x.blocks === 1 ? "1 block" : `${x.blocks} blocks`}</span></button>)}</div>
        </div>
      )}
      {form && <PartyForm initial={form} can={can} taken={kind === "factory" ? ofKind.filter((p) => p.id !== form.id).map((p) => p.company) : undefined} onClose={() => setForm(null)}
        onSave={(p) => { update((d) => { const i = d.parties.findIndex((x) => x.id === p.id); if (i >= 0) d.parties[i] = p; else d.parties.push(p); if (p.kind === "factory" && sectionAccess(ctx.perms).write.has("blocks")) linkBlocks(d, p, form.company); }); setForm(null); }}
        onDelete={ctx.admin ? (id) => { update((d) => { d.parties = d.parties.filter((x) => x.id !== id); }); setForm(null); } : undefined}
        inUse={!!form.id && usedBy(ctx.root, form)} />}
    </div>
  );
}

export function PartyForm({ initial, onSave, onDelete, onClose, inUse, can, taken }: { /** Names already used, when each must be different. */ taken?: string[]; initial: Party; onSave: (p: Party) => void; onDelete?: (id: string) => void; onClose: () => void; inUse: boolean; can: boolean }) {
  const [p, setP] = useState<Party>({ ...initial, mines: [...(initial.mines ?? [])] });
  const [same, setSame] = useState(!initial.shipping);
  const [err, setErr] = useState("");
  const set = <K extends keyof Party>(k: K, v: Party[K]) => setP((x) => ({ ...x, [k]: v }));
  const g = checkGstin(p.gstin);
  const simple = p.kind === "quality" || p.kind === "mine" || p.kind === "godown";
  const twoWay = p.kind === "customer" || p.kind === "supplier";
  const onGstin = (v: string) => setP((x) => {
    const n = { ...x, gstin: v };
    const c = checkGstin(v);
    if (c.ok) { n.state = c.state!; n.pan = c.pan!; }
    return n;
  });
  const save = () => {
    if (!p.company.trim()) return setErr(p.kind === "quality" ? "Enter the quality name." : p.kind === "mine" ? "Enter the mine name." : p.kind === "godown" ? "Enter the godown name." : p.kind === "factory" ? "Enter the factory name." : "Company or firm name is needed.");
    if (taken?.some((x) => x.trim().toLowerCase() === p.company.trim().toLowerCase())) return setErr("This name is already in the list.");
    if (!simple && !p.intl && p.gstin && !g.ok) return setErr("Fix the GSTIN or leave it blank.");
    if (p.intl && !p.country?.trim()) return setErr("Enter the country.");
    const mines = (p.mines ?? []).map((m) => m.trim()).filter(Boolean);
    onSave({ ...p, company: p.company.trim(), mines: p.kind === "supplier" && !p.intl ? mines : undefined, id: p.id || Math.random().toString(36).slice(2, 10), shipping: same ? "" : p.shipping, createdAt: p.createdAt || new Date().toISOString().slice(0, 10) });
  };
  const who = ONE[p.kind];
  const footer = can
    ? <><button className="btn btn-primary" onClick={save}>Save</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}{initial.id && onDelete && <DelButton why={inUse ? "This party is on entries (bills, invoices, payments or blocks). Delete those first." : null} onYes={() => onDelete(initial.id)} />}{initial.id && inUse && <span className="ml-auto text-[0.8rem] text-ink-3">In use, so it can’t be deleted</span>}</>
    : <button className="btn btn-quiet" onClick={onClose}>Close</button>;

  if (simple) {
    return (
      <Drawer open title={initial.id ? p.company || "Edit" : `New ${who}`} onClose={onClose} footer={footer}>
        <Grid>
          <F label={p.kind === "quality" ? "Quality name *" : p.kind === "godown" ? "Godown name *" : "Mine name *"} span={2}><TextIn value={p.company} onChange={(v) => set("company", v)} placeholder={p.kind === "quality" ? "Makrana Albeta" : p.kind === "godown" ? "Main yard" : "Morwad quarry, Rajsamand"} /></F>
          {p.kind === "godown" ? <>
            <F label="Address"><TextIn value={p.billing} onChange={(v) => set("billing", v)} placeholder="Plot 14, RIICO Phase II" /></F>
            <F label="Place"><TextIn value={p.city} onChange={(v) => set("city", v)} placeholder="Kishangarh" /></F>
          </> : p.kind === "quality" ? (
            <F label="Stone"><Sel value={p.stoneType ?? "marble"} onChange={(v) => set("stoneType", v as Party["stoneType"])} options={STONES.map((v) => ({ v, l: v[0].toUpperCase() + v.slice(1) }))} /></F>
          ) : <>
            <F label="Lease / quarry licence no."><TextIn value={p.leaseNo ?? ""} onChange={(v) => set("leaseNo", v)} upper placeholder="ML 41/2009" /></F>
            <F label="Place"><TextIn value={p.city} onChange={(v) => set("city", v)} placeholder="Morwad, Rajsamand" /></F>
          </>}
          <F label="Notes" span={2}><Area value={p.notes} onChange={(v) => set("notes", v)} /></F>
        </Grid>
      </Drawer>
    );
  }

  return (
    <Drawer open title={initial.id ? p.company || "Edit" : `New ${who}`} sub={p.kind === "customer" ? (p.intl ? "Everything an export invoice needs." : "Everything a GST tax invoice needs.") : p.kind === "factory" ? "The factory where your blocks are placed." : p.kind === "transporter" ? "Used for blocks coming in and goods going out." : undefined} onClose={onClose} footer={footer}>
      {twoWay && (
        <div className="mb-5">
          <div className="mb-1.5 text-sm font-medium">{p.kind === "customer" ? "Customer is" : "Supplier is"}</div>
          <div className="inline-flex rounded-full bg-surface-2 p-0.5 text-[0.9rem]" role="radiogroup" aria-label={p.kind === "supplier" ? "Domestic or import" : "Indian or international"}>
            {([[false, p.kind === "supplier" ? "Domestic" : "Indian"], [true, p.kind === "supplier" ? "Import" : "International"]] as const).map(([v, l]) => (
              <button key={l} type="button" role="radio" aria-checked={!!p.intl === v} onClick={() => setP((x) => ({ ...x, intl: v, state: v ? "96" : x.state === "96" ? "08" : x.state, gstin: v ? "" : x.gstin, country: v ? x.country || "" : "" }))}
                className={`rounded-full px-4 py-1.5 transition-colors ${!!p.intl === v ? "bg-surface font-medium shadow-sm" : "text-ink-2"}`}>{l}</button>
            ))}
          </div>
          {p.intl && p.kind === "customer" && <p className="mt-1.5 text-[0.82rem] text-ink-3">Sales to this customer count as export sales and are tracked apart from sales in India.</p>}
          {p.kind === "supplier" && <p className="mt-1.5 text-[0.82rem] text-ink-3">{p.intl ? "Shows under Purchases → Import, with BL and CIF value." : "Shows under Purchases → Domestic, with its mines."}</p>}
        </div>
      )}
      <Section title="Business">
        <Grid>
          <F label={p.kind === "factory" ? "Factory name *" : "Company / firm name *"} span={2}><TextIn value={p.company} onChange={(v) => set("company", v)} placeholder={p.kind === "factory" ? "Balaji Marble Factory" : p.intl ? "Al Noor Building Materials LLC" : "Sharma Tiles & Marble House"} /></F>
          {p.intl ? <>
            <F label="Country *"><TextIn value={p.country ?? ""} onChange={(v) => set("country", v)} list="countries" placeholder="United Arab Emirates" /><datalist id="countries">{COUNTRIES.map((c) => <option key={c} value={c} />)}</datalist></F>
            <F label="Tax / VAT no." hint="Optional"><TextIn value={p.pan} onChange={(v) => set("pan", v)} upper /></F>
          </> : <>
            <F label="GSTIN" err={p.gstin && !g.ok ? g.msg : undefined} hint={g.ok ? `✓ ${g.msg}` : "State and PAN fill in from it"}><TextIn value={p.gstin} onChange={onGstin} upper placeholder="08ABCDE1234F1Z5" /></F>
            <F label="PAN"><TextIn value={p.pan} onChange={(v) => set("pan", v)} upper /></F>
          </>}
          <F label="Owner / proprietor"><TextIn value={p.name} onChange={(v) => set("name", v)} /></F>
          <F label="Contact person"><TextIn value={p.contact} onChange={(v) => set("contact", v)} /></F>
        </Grid>
      </Section>
      {p.kind === "supplier" && !p.intl && (
        <Section title="Mines" aside={<button type="button" className="btn btn-quiet btn-sm" onClick={() => set("mines", [...(p.mines ?? []), ""])}><Plus size={14} />Mine</button>}>
          <p className="mb-2 text-[0.82rem] text-ink-3">Optional. With one mine it is picked on its own in a purchase; with more, you choose.</p>
          <div className="space-y-2">
            {(p.mines ?? []).map((m, i) => (
              <div key={i} className="flex gap-2">
                <div className="flex-1"><TextIn value={m} onChange={(v) => set("mines", (p.mines ?? []).map((x, j) => (j === i ? v : x)))} placeholder="Ulodi quarry, Makrana" /></div>
                <button type="button" className="btn btn-quiet btn-sm !px-2" aria-label="Remove mine" onClick={() => set("mines", (p.mines ?? []).filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              </div>
            ))}
            {!(p.mines ?? []).length && <p className="text-sm text-ink-3">No mines added.</p>}
          </div>
        </Section>
      )}
      <Section title="Contact">
        <Grid>
          <F label="Mobile"><TextIn type="tel" value={p.phone} onChange={(v) => set("phone", v)} placeholder={p.intl ? "With country code, +971 50 123 4567" : "10-digit mobile"} /></F>
          <F label="WhatsApp" hint="Leave blank if same as mobile"><TextIn type="tel" value={p.whatsapp} onChange={(v) => set("whatsapp", v)} /></F>
          <F label="Email" span={2}><TextIn type="email" value={p.email} onChange={(v) => set("email", v)} /></F>
        </Grid>
      </Section>
      <Section title={p.kind === "factory" ? "Factory address" : "Billing address"}>
        <Grid cols={3}>
          <F label="Street / area" span={3}><Area value={p.billing} onChange={(v) => set("billing", v)} /></F>
          <F label="City"><TextIn value={p.city} onChange={(v) => set("city", v)} /></F>
          {p.intl ? <F label="Country"><div className="field">{p.country || "—"}</div></F> : <F label="State" hint="Decides CGST+SGST or IGST"><Sel value={p.state} onChange={(v) => set("state", v)} options={STATE_LIST.map(([k, v]) => ({ v: k, l: `${v} (${k})` }))} /></F>}
          <F label={p.intl ? "Postal code" : "PIN code"}><TextIn value={p.pincode} onChange={(v) => set("pincode", p.intl ? v.slice(0, 12) : v.replace(/\D/g, "").slice(0, 6))} /></F>
        </Grid>
        {p.kind === "customer" && (
          <div className="mt-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} />Ship to the same address</label>
            {!same && <div className="mt-2"><F label="Shipping / site address"><Area value={p.shipping} onChange={(v) => set("shipping", v)} placeholder="Site name, area, city" /></F></div>}
          </div>
        )}
      </Section>
      {p.kind === "jobworker" && (
        <Section title="Usual charge">
          <Grid>
            <F label="Charges"><Sel value={p.jwBasis ?? "sqft"} onChange={(v) => set("jwBasis", v as Party["jwBasis"])} options={[{ v: "sqft", l: "Per sq ft of good slabs" }, { v: "tonne", l: "Per tonne of block" }, { v: "lump", l: "Lump sum per block" }]} /></F>
            {moneyShown() && <F label="Rate" hint="Fills in when sending blocks; can be changed each time"><NumIn value={p.jwRate ?? 0} onChange={(v) => set("jwRate", v)} suffix="₹" /></F>}
          </Grid>
        </Section>
      )}
      {p.kind !== "transporter" && (
        <Section title={p.kind === "customer" ? "Credit" : "Payment"}>
          <Grid>
            <F label="Credit days"><NumIn value={p.creditDays} onChange={(v) => set("creditDays", v)} suffix="days" /></F>
            {p.kind === "customer" && <F label="Credit limit"><NumIn value={p.creditLimit} onChange={(v) => set("creditLimit", v)} suffix="₹" /></F>}
            {p.kind !== "customer" && <F label="Bank (for payments)"><TextIn value={p.bank} onChange={(v) => set("bank", v)} placeholder="Bank, branch, IFSC" /></F>}
          </Grid>
        </Section>
      )}
      <Section title="Notes"><Area value={p.notes} onChange={(v) => set("notes", v)} placeholder={p.kind === "vendor" ? "What they supply: diesel, machine hire, resin, spares" : undefined} /></Section>
    </Drawer>
  );
}
