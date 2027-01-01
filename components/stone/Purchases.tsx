"use client";
import { deleteLot, lotWhy, purchaseWhy } from "@/lib/stone/remove";
import { Key } from "./Shortcuts";
import { defaultFirm, kindLabel } from "@/lib/stone/firms";
import { blockNames, cleanAliases, knownAliases, lotNames } from "@/lib/stone/aliases";
import { Aka, AliasField } from "./Aliases";
import { isDirectBlock } from "@/lib/stone/directblock";
import { useEffect, useMemo, useState } from "react";
import { PackagePlus, Plus, Trash2 } from "lucide-react";
import { baseCost, cbm, daysSince, dmy, lakh, n0, n2, r2, rs, rs2, today, uid, weightCheck, WEIGHT_TOLERANCE , moneyShown, nt } from "@/lib/stone/calc";
import { nextBlockNo, qualities, qualityOf, split } from "@/lib/stone/costing";
import { emptyBlock, emptyParty } from "@/lib/stone/seed";
import type { Block, BlockJobWork, BlockStatus, Grade, ImportBill, JwBasis, Party, SlabLot, StoneType } from "@/lib/stone/types";
import { FINISHES } from "@/lib/stone/jobwork";
import type { Ctx } from "./StoneApp";
import { slabBuys } from "./StoneApp";
import { jwOutOn } from "@/lib/stone/modules";
import { STATUS_LABEL } from "./BlockForm";
import { godowns, whereIs } from "@/lib/stone/godowns";
import { BuyForm, LotForm } from "./Depot";
import { setLotSqft } from "@/lib/stone/jobout";
import { PartyForm } from "./Parties";
import { factoryKey, placeAt } from "@/lib/stone/factories";
import { FactoryField } from "./Factory";
import { draftScope, readDraft, useDraftSaver } from "@/lib/stone/drafts";
import { Area, Badge, Drawer, F, Grid, Note, NumIn, Pick, Section, Sel, Seg, Stat, Table, TextIn, setUrlTab, type Col , DimIn, DimScale, DimUnitPick, useDimUnit, PerTonIn, PerTonPick, perTonHint, usePerTonne, DelButton } from "./ui";

type Tab = "domestic" | "import" | "slabs";
export type Bill = { id: string; blocks: Block[]; imp: boolean };

const STONES: StoneType[] = ["marble", "granite", "sandstone", "quartzite", "onyx", "other"];
const GRADES: Grade[] = ["A", "B", "C", "Commercial"];
const CHARGES = ["Customs duty", "CHA charges", "Port, CFS & line charges", "Freight port to yard", "Insurance", "Other"];
/** Blocks still lying in a godown; once issued for processing or sold they stay on the bill as they are. */
const EARLY: BlockStatus[] = ["godown"];

/** Bought and imported blocks grouped by the bill they came on. Blocks entered one by one before bills each make their own. */
export function bills(blocks: Block[]): Bill[] {
  const m = new Map<string, Block[]>();
  for (const b of blocks) if (b.source !== "own_mine" && !isDirectBlock(b)) m.set(b.purchaseId || b.id, [...(m.get(b.purchaseId || b.id) ?? []), b]);
  return [...m.entries()].map(([id, bs]) => ({ id, blocks: bs, imp: bs[0].source === "import" })).sort((a, b) => (b.blocks[0].date || "").localeCompare(a.blocks[0].date || ""));
}

export default function Purchases({ ctx }: { ctx: Ctx }) {
  const { db } = ctx;
  const C = ctx.costs;
  const blocksOk = ctx.can("blocks") !== "none" && (ctx.mods.buyBlocks || ctx.mods.imports || ctx.mods.processing || jwOutOn(ctx.mods));
  const slabsOk = slabBuys(ctx.can) && (ctx.mods.trading || ctx.mods.depot);
  const allowed: Tab[] = [...(blocksOk ? (["domestic", "import"] as Tab[]) : []), ...(slabsOk ? (["slabs"] as Tab[]) : [])];
  // A dashboard shortcut sends "domestic:new" etc. to open the form straight away
  const [sub0, act, arg] = ctx.sub.split(":");
  const [tabRaw, setTab] = useState<Tab>((sub0 as Tab) || allowed[0] || "domestic");
  const tab: Tab = allowed.includes(tabRaw) ? tabRaw : allowed[0] ?? "domestic";
  const [open, setOpen] = useState<Bill | "new" | null>(() => act === "new" && tab !== "slabs" && ctx.edit("blocks") ? "new" : act === "bill" ? bills(db.blocks).find((x) => x.id === arg) ?? null : null);
  const [buy, setBuy] = useState(act === "new" && tab === "slabs" && ctx.edit("stock"));
  // A new purchase whose supplier turned out to be of the other type (import on a domestic bill, or the other way
  // round): the form opens again as that type with the supplier picked.
  const [lot, setLot] = useState<SlabLot | null>(null);
  const [switchTo, setSwitchTo] = useState<{ supplierId: string; imp: boolean } | null>(null);
  useEffect(() => { if (act) setUrlTab(sub0); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const sup = (id: string) => ctx.root.parties.find((p) => p.id === id);

  const all = useMemo(() => bills(db.blocks), [db.blocks]);
  const rows = all.filter((x) => (tab === "import") === x.imp);
  const slabLots = db.lots.filter((l) => l.source === "purchase");
  const month = all.filter((x) => daysSince(x.blocks[0].date) <= 30);
  const unweighed = db.blocks.filter((b) => b.source !== "own_mine" && !isDirectBlock(b) && b.status === "godown" && !b.tonnes);
  const short = db.blocks.filter((b) => b.source !== "own_mine" && weightCheck(b)?.flag === "short" && b.status !== "written_off");
  const val = (x: Bill) => x.blocks.reduce((a, b) => a + baseCost(b), 0);

  const cols: Col<Bill>[] = [
    { key: "d", label: "Date", render: (x) => dmy(x.blocks[0].date), sort: (x) => x.blocks[0].date },
    { key: "s", label: "Supplier", render: (x) => <div><div className="font-medium">{sup(x.blocks[0].supplierId)?.company ?? (x.imp ? x.blocks[0].mine || "Import" : "—")}</div><div className="text-[0.8rem] text-ink-3">{x.imp ? `BL ${(x.blocks[0].imp || null)?.blNo || "pending"}` : x.blocks[0].invoiceNo || "No bill no."}{!x.imp && x.blocks[0].mine ? ` · ${x.blocks[0].mine}` : ""}</div></div>, sort: (x) => sup(x.blocks[0].supplierId)?.company ?? "" },
    { key: "q", label: "Quality", render: (x) => [...new Set(x.blocks.map((b) => b.variety))].join(", ") },
    { key: "n", label: "Blocks", align: "right", render: (x) => <div><div>{x.blocks.length}</div><div className="max-w-[18ch] truncate text-[0.78rem] text-ink-3">{x.blocks.map((b) => b.no).join(", ")}</div></div>, sort: (x) => x.blocks.length },
    { key: "bt", label: "Billed", align: "right", render: (x) => `${n2(x.blocks.reduce((a, b) => a + b.billedTonnes, 0))} t` },
    { key: "rt", label: "Received", align: "right", render: (x) => { const r = x.blocks.reduce((a, b) => a + b.tonnes, 0); const bt = x.blocks.reduce((a, b) => a + b.billedTonnes, 0); return r ? <span className={bt && Math.abs(r - bt) / bt > WEIGHT_TOLERANCE ? "font-medium text-neg" : ""}>{n2(r)} t</span> : <span className="text-ink-3">Not yet</span>; } },
    ...(C ? [{ key: "v", label: "Value", align: "right" as const, render: (x: Bill) => rs(val(x)), sort: (x: Bill) => val(x) }] : []),
    { key: "st", label: "Status", render: (x) => { const m = new Map<string, number>(); for (const b of x.blocks) m.set(whereIs(b), (m.get(whereIs(b)) ?? 0) + 1); return <div className="flex flex-wrap gap-1">{[...m.entries()].map(([k, n]) => <Badge key={k} tone={k === STATUS_LABEL.sold || k === STATUS_LABEL.processed ? "good" : k === STATUS_LABEL.written_off ? "neg" : "plain"}>{x.blocks.length > 1 ? `${n} ` : ""}{k}</Badge>)}</div>; } },
  ];
  const lotCols: Col<SlabLot>[] = [
    { key: "d", label: "Date", render: (l) => dmy(l.createdAt), sort: (l) => l.createdAt },
    { key: "s", label: "Supplier", render: (l) => <div><div className="font-medium">{sup(l.supplierId ?? "")?.company ?? "—"}</div><div className="text-[0.8rem] text-ink-3">{l.invoiceNo || "No bill no."}</div></div> },
    { key: "l", label: "Lot", render: (l) => <div><div className="font-medium">{l.lotNo}</div><div className="text-[0.8rem] text-ink-3">{l.variety} · {l.thicknessMm} mm {l.finish}</div><Aka names={l.aliases} /></div> },
    { key: "q", label: "Sq ft", align: "right", render: (l) => n0(l.sqft) },
    ...(C ? [{ key: "c", label: "Landed ₹/sq ft", align: "right" as const, render: (l: SlabLot) => rs2(l.sqft ? l.cost / l.sqft : 0) }] : []),
  ];

  if (open) {
    const fresh = open === "new";
    return <PurchaseForm key={fresh && switchTo ? `as-${switchTo.supplierId}` : "form"} ctx={ctx} bill={fresh ? null : open} imp={fresh ? switchTo?.imp ?? tab === "import" : open.imp}
      startSupplier={fresh ? switchTo?.supplierId : undefined} onSwitch={fresh ? (supplierId, imp) => setSwitchTo({ supplierId, imp }) : undefined}
      onClose={() => { setOpen(null); setSwitchTo(null); }} />;
  }
  if (buy) return <BuyForm ctx={ctx} onClose={() => setBuy(false)} />;
  return (
    <div>
      <div className="stats grid grid-cols-2 lg:grid-cols-4 lg:gap-3">
        {C ? <Stat label="Bought, last 30 days" value={lakh(month.reduce((a, x) => a + val(x), 0))} sub={`${month.length} bills · ${month.reduce((a, x) => a + x.blocks.length, 0)} blocks`} /> : <Stat label="Bills, last 30 days" value={`${month.length}`} sub={`${month.reduce((a, x) => a + x.blocks.length, 0)} blocks`} />}
        <Stat label="Received weight to enter" value={`${unweighed.length} blocks`} sub={unweighed.length ? `${n0(unweighed.reduce((a, b) => a + b.billedTonnes, 0))} t billed; costing uses it until then` : "Every block is weighed"} tone={unweighed.length ? "warn" : undefined} />
        <Stat label="Short weight" value={`${short.length} blocks`} sub={short.length ? `${n2(short.reduce((a, b) => a + b.billedTonnes - b.tonnes, 0))} t less than billed` : "All within ±5% of the bills"} tone={short.length ? "warn" : undefined} />
        <Stat label="Import bills" value={`${all.filter((x) => x.imp).length}`} sub={`${all.filter((x) => !x.imp).length} domestic`} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 lg:mt-8 lg:gap-3">
        <Seg tour="tabs" value={tab} onChange={setTab} tabs={([
          { key: "domestic", label: "Domestic", count: all.filter((x) => !x.imp).length },
          { key: "import", label: "Import", count: all.filter((x) => x.imp).length },
          { key: "slabs", label: "Slabs bought", count: slabLots.length },
        ] as { key: Tab; label: string; count: number }[]).filter((t) => allowed.includes(t.key))} />
        <div className="ml-auto flex gap-2">
          {tab !== "slabs" && ctx.edit("blocks") && <button data-tour="add" className={`btn btn-primary btn-sm ${tab === "domestic" ? "max-lg:hidden" : ""}`} onClick={() => setOpen("new")}><Plus size={15} />{tab === "import" ? "New import purchase" : "New purchase"}{tab !== "import" && <Key k="Alt+P" />}</button>}
          {tab === "slabs" && ctx.edit("stock") && <button data-tour="add-slabs" className="btn btn-primary btn-sm" onClick={() => setBuy(true)}><PackagePlus size={15} />Slabs bought</button>}
        </div>
      </div>
      <div className="mt-4">
        {tab !== "slabs" && <Table card={{ title: "s", side: C ? "v" : "bt", facts: ["d", "n", "q"] }} rows={rows} cols={cols} onRow={setOpen} edit={ctx.edit("blocks") ? setOpen : undefined} search={(x) => `${sup(x.blocks[0].supplierId)?.company ?? ""} ${x.blocks.map((b) => `${b.no} ${blockNames(b)} ${b.vehicleNo}`).join(" ")} ${x.blocks[0].invoiceNo} ${(x.blocks[0].imp || null)?.blNo ?? ""}`} del={ctx.admin ? { name: (x) => `the purchase${x.blocks[0].invoiceNo ? ` bill ${x.blocks[0].invoiceNo}` : ""} from ${sup(x.blocks[0].supplierId)?.company ?? "the supplier"} (${x.blocks.length} block${x.blocks.length > 1 ? "s" : ""})`, why: (x) => purchaseWhy(ctx.root, x.blocks), onYes: (x) => { ctx.update((d) => { d.blocks = d.blocks.filter((b) => !x.blocks.some((y) => y.id === b.id)); }); ctx.say("Purchase deleted", "good"); } } : undefined} empty={tab === "import" ? "No import purchases yet. Add the overseas supplier under Masters → Suppliers as Import first." : "No purchases yet."} />}
        {tab === "slabs" && <Table card={{ title: "s", side: "q", facts: ["d", "l", "c"] }} rows={[...slabLots].reverse()} cols={lotCols} edit={ctx.edit("stock") ? setLot : undefined} search={(l) => `${l.lotNo} ${lotNames(ctx.root, l)} ${l.invoiceNo ?? ""} ${sup(l.supplierId ?? "")?.company ?? ""}`} del={ctx.admin ? { name: (l) => `lot ${l.lotNo}`, why: (l) => lotWhy(ctx.root, l), onYes: (l) => { ctx.update((d) => { deleteLot(d, l.id); }); ctx.say(`Lot ${l.lotNo} deleted`, "good"); } } : undefined} empty="No slabs bought yet." />}
      </div>
      {lot && <LotForm ctx={ctx} lot={lot} onClose={() => setLot(null)} onSave={(l, sqft) => { ctx.update((d) => { const i = d.lots.findIndex((x) => x.id === l.id); if (i >= 0) d.lots[i] = l; if (sqft) setLotSqft(d, l.id, sqft); }); setLot(null); }} />}
    </div>
  );
}

type Line = { id: string; quality: string; no: string; auto: boolean; stoneType: StoneType; grade: Grade; billed: number; received: number; l: number; w: number; h: number; rate: number; aliases?: string[]; old?: Block };
type Head = {
  supplierId: string; date: string; invoiceNo: string; mine: string; leaseNo: string; rateBasis: Block["rateBasis"];
  eRawanna: string; royalty: number; dmft: number; ewayBill: string;
  vehicleNo: string; driver: string; driverPhone: string; transporterId: string; freight: number; loading: number; otherCost: number; freightIncl: boolean;
  godown: string; factory?: string; factoryId?: string; receivedOn: string; weighSlip: string; defects: string; notes: string; imp: ImportBill;
};

/** What a new purchase's draft keeps: everything typed in the form. */
type PDraft = { h: Head; lines: Line[]; firmId: string; atJw: boolean; jw: { workerId: string; newName: string; basis: JwBasis; rate: number; thicknessMm: number; finish: string; nos?: Record<string, string> } };

const emptyImp = (): ImportBill => ({ blNo: "", blDate: "", vessel: "", port: "", cif: 0, charges: [] });

function PurchaseForm({ ctx, bill, imp, onClose, startSupplier, onSwitch }: {
  ctx: Ctx; bill: Bill | null; imp: boolean; onClose: () => void;
  /** A new purchase opened for this supplier. */ startSupplier?: string;
  /** New purchases only: reopen the form as the other type (domestic or import) for a supplier of that type. */ onSwitch?: (supplierId: string, imp: boolean) => void;
}) {
  const { db, update } = ctx;
  const C = ctx.costs;
  const S = db.settings;
  const can = ctx.edit("blocks");
  const suppliers = db.parties.filter((p) => p.kind === "supplier" && !!p.intl === imp);
  // Suppliers of the other type are listed too, below, so a supplier saved as Import is never "missing" on a domestic bill.
  const otherSuppliers = db.parties.filter((p) => p.kind === "supplier" && !!p.intl !== imp);
  const started = startSupplier ? db.parties.find((p) => p.id === startSupplier) : undefined;
  // A new purchase keeps a draft as you type (see lib/stone/drafts.ts); opening it again picks up where you left off.
  // Opened for a supplier of the other type (startSupplier), it starts fresh with that supplier.
  const dKey = bill ? null : `${draftScope(ctx.mode, ctx.me)}:purchase:${imp ? "import" : "domestic"}`;
  const [draft] = useState(() => (startSupplier ? null : readDraft<PDraft>(dKey)));
  const transporters = db.parties.filter((p) => p.kind === "transporter");
  const quals = qualities(db);
  const sum = (k: "royalty" | "dmft" | "freight" | "loading" | "otherCost") => (bill?.blocks ?? []).reduce((a, b) => a + (b[k] || 0), 0);
  const [h, setH] = useState<Head>(() => {
    if (draft?.h) return draft.h;
    const f = bill?.blocks[0];
    const old = f?.imp || null;
    return {
      supplierId: f?.supplierId ?? started?.id ?? "", date: f?.date || today(), invoiceNo: f?.invoiceNo ?? "", mine: f?.mine ?? (started?.mines?.length === 1 ? started.mines[0] : ""), leaseNo: f?.leaseNo ?? "", rateBasis: f?.rateBasis ?? (imp ? "cbm" : "tonne"),
      eRawanna: f?.eRawanna ?? "", royalty: sum("royalty"), dmft: sum("dmft"), ewayBill: f?.ewayBill ?? "",
      vehicleNo: f?.vehicleNo ?? "", driver: f?.driver ?? "", driverPhone: f?.driverPhone ?? "", transporterId: f?.transporterId ?? "", freight: sum("freight"), loading: sum("loading"), otherCost: sum("otherCost"), freightIncl: !!f?.freightIncl,
      godown: f?.godown || godowns(db)[0] || "", factory: f?.factory, factoryId: f?.factoryId, receivedOn: f?.receivedOn ?? "", weighSlip: f?.weighSlip ?? "", defects: "", notes: f?.notes ?? "",
      // Import blocks entered before bills: their landed cost becomes one charge, so nothing is lost.
      imp: old ? structuredClone(old) : f && imp ? { ...emptyImp(), charges: [{ label: "Landed cost", amount: bill!.blocks.reduce((a, b) => a + b.importCost, 0), note: "Entered before" }] } : emptyImp(),
    };
  });
  const [lines, setLines] = useState<Line[]>(() => draft?.lines?.length ? draft.lines : bill
    ? bill.blocks.map((b) => ({ id: b.id, quality: b.variety, no: b.no, auto: false, stoneType: b.stoneType, grade: b.grade, billed: b.billedTonnes, received: b.tonnes, l: b.l, w: b.w, h: b.h, rate: b.rate, aliases: b.aliases, old: b }))
    : [{ id: uid(), quality: "", no: "", auto: true, stoneType: "marble", grade: "A", billed: 0, received: 0, l: 0, w: 0, h: 0, rate: 0 }]);
  const [err, setErr] = useState("");
  // Bought from the group view: the purchase must go to one firm (default: the unit that keeps blocks).
  const pickFirm = !bill && !ctx.firm && ctx.firms.length > 1;
  const [firmId, setFirmId] = useState(() => (pickFirm ? (draft?.firmId && ctx.firms.some((f) => f.id === draft.firmId) ? draft.firmId : defaultFirm(ctx.firms, "blocks")?.id ?? "") : ""));
  const [unit, setUnit] = useDimUnit();
  const [perTon, setPerTon] = usePerTonne();
  // A distribution firm that cuts at job workers: a new purchase can go straight from the mine to the job worker
  // (ticked by default), with the job worker and the cutting rate entered here. Then no godown is needed.
  const buyer = pickFirm ? ctx.firms.find((f) => f.id === firmId) : ctx.firm;
  const direct = !bill && jwOutOn(buyer ? buyer.modules : ctx.mods);
  const workers = db.parties.filter((p) => p.kind === "jobworker");
  const [atJw, setAtJw] = useState(draft?.atJw ?? true);
  const toJw = direct && atJw;
  const [jw, setJw] = useState(() => draft?.jw ?? ({ workerId: workers[0]?.id ?? "", newName: "", basis: (workers[0]?.jwBasis ?? "sqft") as JwBasis, rate: workers[0]?.jwRate ?? 0, thicknessMm: 18, finish: "Polished", nos: {} as Record<string, string> }));
  const jwNo = (id: string) => (jw.nos ?? {})[id] ?? "";
  const setJwNo = (id: string, v: string) => setJw((x) => ({ ...x, nos: { ...(x.nos ?? {}), [id]: v } }));
  const setJ = (p: Partial<typeof jw>) => setJw((x) => ({ ...x, ...p }));
  const pickWorker = (id: string) => { const p = workers.find((x) => x.id === id); setJ({ workerId: id, ...(p?.jwBasis ? { basis: p.jwBasis } : {}), ...(p?.jwRate ? { rate: p.jwRate } : {}) }); };
  const setHd = <K extends keyof Head>(k: K, v: Head[K]) => setH((x) => ({ ...x, [k]: v }));
  const setLine = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const supplier = db.parties.find((p) => p.id === h.supplierId);
  const mines = supplier?.mines ?? [];
  const discardDraft = useDraftSaver<PDraft>(dKey, { label: imp ? "New import purchase" : "New purchase", detail: supplier?.company, view: "purchases", sub: `${imp ? "import" : "domestic"}:new` }, { h, lines, firmId, atJw, jw });

  // Block nos. for lines set to auto, worked out in order so two new lines never get the same one.
  const nos = useMemo(() => {
    const taken = lines.filter((x) => !x.auto).map((x) => x.no);
    const others = db.blocks.filter((b) => !lines.some((x) => x.id === b.id));
    return lines.map((x) => { if (!x.auto) return x.no; const n = nextBlockNo({ ...db, blocks: others }, x.quality || "Block", taken); taken.push(n); return n; });
  }, [lines, db]);

  const [newSup, setNewSup] = useState<Party | null>(null);
  const canAddSup = ctx.edit("parties");
  const addSupplier = (name: string) => setNewSup({ ...emptyParty("supplier"), company: name, ...(imp ? { intl: true, state: "96", country: "" } : {}) });
  const OTHER = "other:";
  const pickSupplier = (id: string, made?: Party) => {
    if (id.startsWith(OTHER)) {
      const oid = id.slice(OTHER.length);
      const o = made ?? db.parties.find((x) => x.id === oid);
      if (onSwitch) { discardDraft(); onSwitch(oid, !imp); ctx.say(`${o?.company ?? "This supplier"} is ${imp ? "a domestic" : "an import"} supplier, so this is now ${imp ? "a domestic" : "an import"} purchase`, "good"); }
      else ctx.say(`${o?.company ?? "This supplier"} is ${imp ? "a domestic" : "an import"} supplier. To use it on this bill, change it to ${imp ? "Import" : "Domestic"} in Masters → Suppliers.`, "neg");
      return;
    }
    const p = made ?? db.parties.find((x) => x.id === id);
    const ms = p?.mines ?? [];
    setH((x) => ({ ...x, supplierId: id, mine: ms.length === 1 ? ms[0] : ms.includes(x.mine) ? x.mine : "" }));
  };
  const addLine = () => setLines((ls) => [...ls, { id: uid(), quality: ls[ls.length - 1]?.quality ?? "", no: "", auto: true, stoneType: ls[ls.length - 1]?.stoneType ?? "marble", grade: "A", billed: 0, received: 0, l: 0, w: 0, h: 0, rate: ls[ls.length - 1]?.rate ?? 0 }]);
  const locked = (x: Line) => !!x.old && !EARLY.includes(x.old.status);

  const weights = lines.map((x) => x.received || x.billed || (x.l * x.w * x.h) / 1e6);
  const landedTotal = h.imp.cif + h.imp.charges.reduce((a, c) => a + c.amount, 0);
  const valueOf = (x: Line) => x.rate * (h.rateBasis === "cbm" ? cbm(x) : x.received || x.billed);
  const stone = imp ? landedTotal : lines.reduce((a, x) => a + valueOf(x), 0);
  const total = stone + (imp ? 0 : h.royalty + h.dmft) + h.freight + h.loading + h.otherCost;
  const tonnes = lines.reduce((a, x) => a + (x.received || x.billed), 0);
  const suggestRoyalty = Math.round(lines.reduce((a, x) => a + x.billed, 0) * S.royaltyPerTonne);

  const save = () => {
    // Must-haves, from how blocks are billed and moved: see lib/stone/required.ts.
    if (pickFirm && !firmId) return setErr("Choose the firm that bought these blocks.");
    if (!h.supplierId) return setErr("Choose the supplier.");
    if (!h.date) return setErr("Enter the date on the bill.");
    if (!lines.length) return setErr("Add at least one block.");
    if (lines.some((x) => !x.quality.trim())) return setErr("Pick the quality on every line.");
    if (lines.some((x) => !x.billed && !x.received)) return setErr("Enter the billed quantity on every line.");
    if (lines.some((x) => !(x.l > 0 && x.w > 0 && x.h > 0))) return setErr("Enter length, width and height of every block. They give the volume (CBM) and the volumetric weight.");
    if (C && !imp && lines.some((x) => !(x.rate > 0))) return setErr("Enter the block price (rate) on every line.");
    if (imp && C && !(h.imp.cif > 0)) return setErr("Enter the CIF value of the bill.");
    if (toJw && !jw.workerId && !jw.newName.trim()) return setErr("Pick the job worker the blocks go to, or type a new one's name.");
    if (toJw) { const miss = lines.findIndex((x) => !locked(x) && !jwNo(x.id).trim()); if (miss >= 0) return setErr(`Enter the job worker's block no. for ${lines[miss].no ? `block ${lines[miss].no}` : `block ${miss + 1}`}.`); }
    if (ctx.money && toJw && !(jw.rate > 0)) return setErr(`Enter the cutting rate ${jw.basis === "sqft" ? "per sq ft" : jw.basis === "tonne" ? "per tonne" : "(lump sum per block)"}.`);
    if (!toJw && !h.godown && lines.some((x) => !locked(x))) return setErr(godowns(db).length ? "Choose the godown the blocks go into." : "Add a godown under Masters → Godowns first.");
    const clash = nos.find((n, i) => !n.trim() || nos.indexOf(n) !== i || db.blocks.some((b) => b.no.trim().toLowerCase() === n.trim().toLowerCase() && !lines.some((x) => x.id === b.id)));
    if (clash !== undefined) return setErr(clash.trim() ? `Block ${clash} is already in your register.` : "Enter a block no. or tick Auto.");
    const pid = bill?.blocks[0]?.purchaseId || bill?.id || uid();
    const newWorker: Party | null = toJw && !jw.workerId ? { ...emptyParty("jobworker"), id: uid(), company: jw.newName.trim(), jwBasis: jw.basis, jwRate: jw.rate, createdAt: today() } : null;
    const workerId = newWorker?.id ?? jw.workerId;
    const share = (amt: number) => split(amt, weights);
    const roy = share(imp ? 0 : h.royalty), dm = share(imp ? 0 : h.dmft), fr = share(h.freight), ld = share(h.loading), ot = share(h.otherCost), ic = share(imp ? landedTotal : 0);
    const moved = !!bill && factoryKey(ctx.root, h) !== factoryKey(ctx.root, bill.blocks[0] ?? {});
    const out: Block[] = lines.map((x, i) => {
      const b: Block = x.old ? structuredClone(x.old) : { ...emptyBlock(), id: x.id };
      const q = qualityOf(db, x.quality);
      Object.assign(b, {
        no: nos[i].trim().toUpperCase(), variety: x.quality.trim(), aliases: cleanAliases(x.aliases, x.quality), stoneType: q?.stoneType ?? x.stoneType, grade: x.grade, billedTonnes: x.billed, tonnes: x.received, l: x.l, w: x.w, h: x.h,
        source: imp ? "import" : "purchase", supplierId: h.supplierId, mine: imp ? supplier?.country ?? "" : h.mine, leaseNo: h.leaseNo, date: h.date, invoiceNo: h.invoiceNo,
        rate: imp ? 0 : x.rate, rateBasis: h.rateBasis, royalty: roy[i], dmft: dm[i], eRawanna: h.eRawanna, ewayBill: h.ewayBill,
        vehicleNo: h.vehicleNo, driver: h.driver, driverPhone: h.driverPhone, transporterId: h.transporterId, freight: fr[i], loading: ld[i], otherCost: ot[i], freightIncl: h.freightIncl || undefined,
        importCost: ic[i], imp: imp ? structuredClone(h.imp) : undefined, weighSlip: h.weighSlip, notes: h.notes, purchaseId: pid,
      } satisfies Partial<Block>);
      if (!b.imp) delete b.imp;
      if (!b.freightIncl) delete b.freightIncl;
      if (!x.old && h.defects) b.defects = h.defects;
      if (!x.old && pickFirm) b.firmId = firmId;
      if (!locked(x) && toJw) {
        // Straight to the job worker: the truck from the mine unloads there, so its freight stays on the purchase.
        const j: BlockJobWork = { workerId, sentOn: h.receivedOn || h.date, vehicleNo: h.vehicleNo.trim().toUpperCase(), freightOut: 0, basis: jw.basis, rate: jw.rate, thicknessMm: jw.thicknessMm, finish: jw.finish, costs: [], inwards: [], note: "Direct from the supplier" };
        j.workerBlockNo = jwNo(x.id).trim().toUpperCase();
        b.jw = j;
        b.status = "processing";
        b.processOn = j.sentOn;
        b.godown = "";
        placeAt(b);
        b.receivedOn = h.receivedOn || "";
      } else if (!locked(x)) {
        // A purchase puts its blocks straight into the godown.
        b.status = "godown";
        b.godown = h.godown;
        // On an old bill, blocks may lie at different factories: they change only when the name here was changed.
        if (!x.old || moved) placeAt(b, h);
        b.receivedOn = h.receivedOn || b.receivedOn || h.date || today();
      }
      return b;
    });
    const gone = (bill?.blocks ?? []).filter((b) => !lines.some((x) => x.id === b.id)).map((b) => b.id);
    update((d) => {
      if (newWorker) d.parties.push(newWorker);
      d.blocks = d.blocks.filter((b) => !gone.includes(b.id));
      for (const b of out) { const i = d.blocks.findIndex((x) => x.id === b.id); if (i >= 0) d.blocks[i] = b; else d.blocks.push(b); }
    });
    discardDraft();
    ctx.say(bill ? "Purchase saved" : `${out.length} block${out.length > 1 ? "s" : ""} added from ${supplier?.company ?? "the supplier"}${toJw ? `, at ${newWorker?.company ?? workers.find((p) => p.id === workerId)?.company ?? "the job worker"}` : ""}`, "good");
    onClose();
  };
  const del = () => {
    if (!bill) return;
    update((d) => { d.blocks = d.blocks.filter((b) => !bill.blocks.some((x) => x.id === b.id)); });
    onClose();
  };

  return (
    <Drawer open wide page title={bill ? `${imp ? "Import purchase" : "Purchase"} · ${supplier?.company ?? ""}` : imp ? "New import purchase" : "New purchase"} sub="One bill, one or more blocks. Costing follows the weight received; until then, the billed weight." onClose={onClose}
      footer={can ? <><button className="btn btn-primary" onClick={save}>{bill ? "Save" : `Add ${lines.length} block${lines.length > 1 ? "s" : ""}`}</button><button className="btn btn-quiet" onClick={() => { discardDraft(); onClose(); }}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}{bill && ctx.admin && <DelButton label="Delete purchase" why={purchaseWhy(ctx.root, bill.blocks)} onYes={del} />}</> : <button className="btn btn-quiet" onClick={onClose}>Close</button>}>
      <Section title="Supplier">
        <Grid cols={3}>
          {pickFirm && <F label="Bought by *" span={3} hint="The firm whose godown the blocks go into"><Sel value={firmId} onChange={setFirmId} placeholder="Choose firm" options={ctx.firms.map((f) => ({ v: f.id, l: `${f.name} · ${kindLabel(f.kind)}` }))} /></F>}
          <F box label="Supplier *" span={2} hint={!suppliers.length ? (canAddSup ? `No ${imp ? "import" : "domestic"} suppliers yet. Add one from the list.` : `Ask your owner to add ${imp ? "an import" : "a domestic"} supplier under Masters → Suppliers.`) : supplier ? [supplier.city, supplier.intl ? supplier.country : supplier.gstin].filter(Boolean).join(" · ") : undefined}>
            <Pick align="left" onPick={(id) => pickSupplier(id)} placeholder={supplier ? supplier.company : "Choose supplier"} search="Search suppliers, city, mine…" empty="No supplier matches"
              onAdd={canAddSup ? addSupplier : undefined} addLabel={`Add new ${imp ? "import " : ""}supplier`} options={[
                ...suppliers.map((p) => ({ v: p.id, l: p.company, sub: [p.city, p.intl ? p.country : (p.mines ?? []).join(", ")].filter(Boolean).join(" · ") })),
                ...otherSuppliers.map((p) => ({ v: OTHER + p.id, l: p.company, find: imp ? "domestic" : "import",
                  sub: [`${imp ? "Domestic" : "Import"} supplier`, p.intl ? p.country : p.city, onSwitch ? `opens ${imp ? "a domestic" : "an import"} purchase` : `change it in Masters to use here`].filter(Boolean).join(" · ") })),
              ]} />
          </F>
          <F label="Date *" hint="Today unless you change it"><TextIn type="date" value={h.date} onChange={(v) => setHd("date", v)} /></F>
          {!imp && (mines.length > 1
            ? <F label="Mine" span={2}><Sel value={h.mine} onChange={(v) => setHd("mine", v)} placeholder="Choose the mine" options={mines.map((m) => ({ v: m, l: m }))} /></F>
            : <F label="Mine" span={2} hint={mines.length === 1 ? "The supplier's only mine" : "Optional. Add the supplier's mines in Masters to pick from a list"}><TextIn value={h.mine} onChange={(v) => setHd("mine", v)} placeholder="Ulodi quarry, Makrana" /></F>)}
          {!imp && <F label="Lease / quarry licence no."><TextIn value={h.leaseNo} onChange={(v) => setHd("leaseNo", v)} upper placeholder="ML 41/2009" /></F>}
        </Grid>
      </Section>

      <Section title={`Blocks · ${lines.length}`} aside={<div className="flex flex-wrap items-center gap-2"><DimUnitPick unit={unit} onChange={setUnit} />{can && <button className="btn btn-quiet btn-sm" onClick={addLine}><Plus size={14} />Add quality / block</button>}</div>}>
        {!quals.length && <div className="mb-3"><Note>Add your stone qualities under Masters → Quality to pick them here.</Note></div>}
        <div className="space-y-2.5">
          {lines.map((x, i) => (
            <div key={x.id} className="rounded-2xl bg-surface p-3">
              <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,0.8fr)_auto]">
                <F box label="Quality (actual name) *"><Pick align="left" onPick={(v) => setLine(i, { quality: v, stoneType: qualityOf(db, v)?.stoneType ?? x.stoneType })} placeholder={x.quality || "Choose quality"} search="Search qualities…" empty="No quality matches" options={quals.map((q) => ({ v: q, l: q, sub: qualityOf(db, q)?.stoneType, find: knownAliases(ctx.root, q).join(" ") }))} /></F>
                <F box label="Block no.">
                  <div className="flex items-center gap-2">
                    {x.auto ? <div className="field num flex-1 text-ink-2">{nos[i]}</div> : <div className="flex-1"><TextIn value={x.no} onChange={(v) => setLine(i, { no: v })} upper placeholder="MW-233" /></div>}
                    {!x.old && <label className="flex shrink-0 items-center gap-1 text-[0.8rem]"><input type="checkbox" checked={x.auto} onChange={(e) => setLine(i, { auto: e.target.checked, no: e.target.checked ? "" : nos[i] })} />Auto</label>}
                  </div>
                </F>
                <F label="Stone"><Sel value={x.stoneType} onChange={(v) => setLine(i, { stoneType: v as StoneType })} options={STONES.map((v) => ({ v, l: v[0].toUpperCase() + v.slice(1) }))} /></F>
                <F label="Grade"><Sel value={x.grade} onChange={(v) => setLine(i, { grade: v as Grade })} options={GRADES.map((v) => ({ v, l: v }))} /></F>
                {can && lines.length > 1 && !locked(x) ? <button className="btn btn-quiet btn-sm mb-0.5 !px-2" aria-label="Remove line" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 size={14} /></button> : <span />}
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-6">
                <F label="Billed qty *"><NumIn value={x.billed} onChange={(v) => setLine(i, { billed: v })} suffix="t" /></F>
                <F label="Received qty" hint={!x.received ? "Fill when it arrives" : x.billed && (x.billed - x.received) / x.billed > WEIGHT_TOLERANCE ? `${nt(x.billed - x.received)} t short` : undefined}><NumIn value={x.received} onChange={(v) => setLine(i, { received: v })} suffix="t" /></F>
                <F label="Length *"><DimIn value={x.l} onChange={(v) => setLine(i, { l: v })} unit={unit} /></F>
                <F label="Width *"><DimIn value={x.w} onChange={(v) => setLine(i, { w: v })} unit={unit} /></F>
                <F label="Height *"><DimIn value={x.h} onChange={(v) => setLine(i, { h: v })} unit={unit} /></F>
                {C && !imp ? <F label="Block price *"><NumIn value={x.rate} onChange={(v) => setLine(i, { rate: v })} suffix={h.rateBasis === "cbm" ? "₹/CBM" : "₹/t"} /></F> : null}
              </div>
              <div className="mt-2"><AliasField value={x.aliases} onChange={(v) => setLine(i, { aliases: v })} actual={x.quality} known={knownAliases(ctx.root, x.quality)} /></div>
              {x.l > 0 && x.w > 0 && x.h > 0 && <DimScale dims={[["L", x.l], ["W", x.w], ["H", x.h]]} />}
              {locked(x) && <p className="mt-1.5 text-[0.78rem] text-ink-3">{STATUS_LABEL[x.old!.status]}: this block stays in the bill but can’t be removed.</p>}
            </div>
          ))}
        </div>
      </Section>

      {imp ? (
        <Section title="Bill of lading and CIF">
          <Grid cols={3}>
            <F label="BL no."><TextIn value={h.imp.blNo} onChange={(v) => setHd("imp", { ...h.imp, blNo: v })} upper /></F>
            <F label="BL date"><TextIn type="date" value={h.imp.blDate} onChange={(v) => setHd("imp", { ...h.imp, blDate: v })} /></F>
            <F label="Vessel"><TextIn value={h.imp.vessel} onChange={(v) => setHd("imp", { ...h.imp, vessel: v })} /></F>
            <F label="Port of discharge"><TextIn value={h.imp.port} onChange={(v) => setHd("imp", { ...h.imp, port: v })} list="imp-ports" placeholder="Mundra" /><datalist id="imp-ports">{["Mundra", "Pipavav", "Nhava Sheva", "Kandla", "Hazira", "ICD Kanakpura, Jaipur"].map((p) => <option key={p} value={p} />)}</datalist></F>
            <F label="Supplier invoice no."><TextIn value={h.invoiceNo} onChange={(v) => setHd("invoiceNo", v)} upper /></F>
            {C && <F label="CIF value *" hint="For the whole bill, in rupees"><NumIn value={h.imp.cif} onChange={(v) => setHd("imp", { ...h.imp, cif: v })} suffix="₹" /></F>}
          </Grid>
          {C && (
            <div className="mt-4">
              <div className="mb-2 flex items-center gap-2"><span className="text-[0.9rem] font-medium">Additional charges</span><button type="button" className="btn btn-quiet btn-sm ml-auto" onClick={() => setHd("imp", { ...h.imp, charges: [...h.imp.charges, { label: CHARGES[h.imp.charges.length] ?? "Other", amount: 0, note: "" }] })}><Plus size={14} />Charge</button></div>
              <div className="space-y-2">
                {h.imp.charges.map((c, i) => (
                  <div key={i} className="grid items-end gap-2 rounded-xl bg-surface p-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,0.9fr)_minmax(0,1.4fr)_auto]">
                    <F label="Charge"><TextIn value={c.label} onChange={(v) => setHd("imp", { ...h.imp, charges: h.imp.charges.map((y, j) => (j === i ? { ...y, label: v } : y)) })} list="imp-charges" /></F>
                    <F label="Amount"><NumIn value={c.amount} onChange={(v) => setHd("imp", { ...h.imp, charges: h.imp.charges.map((y, j) => (j === i ? { ...y, amount: v } : y)) })} suffix="₹" /></F>
                    <F label="Note"><TextIn value={c.note} onChange={(v) => setHd("imp", { ...h.imp, charges: h.imp.charges.map((y, j) => (j === i ? { ...y, note: v } : y)) })} placeholder="Bill of entry no., CHA bill" /></F>
                    <button type="button" className="btn btn-quiet btn-sm mb-0.5 !px-2" aria-label="Remove charge" onClick={() => setHd("imp", { ...h.imp, charges: h.imp.charges.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>
                  </div>
                ))}
                <datalist id="imp-charges">{CHARGES.map((c) => <option key={c} value={c} />)}</datalist>
                {!h.imp.charges.length && <p className="text-sm text-ink-3">Duty, CHA, port and freight to the yard, each with a note.</p>}
              </div>
            </div>
          )}
        </Section>
      ) : (
        <Section title="Bill">
          <Grid cols={3}>
            <F label="Bill / invoice no."><TextIn value={h.invoiceNo} onChange={(v) => setHd("invoiceNo", v)} upper /></F>
            {C && <F label="Rate is per *"><Sel value={h.rateBasis} onChange={(v) => setHd("rateBasis", v as Block["rateBasis"])} options={[{ v: "tonne", l: "Tonne" }, { v: "cbm", l: "CBM" }]} /></F>}
          </Grid>
        </Section>
      )}

      {!imp && (
        <Section title="Royalty & papers">
          <Grid cols={3}>
            <F label="e-Rawanna no." hint="Travels with the vehicle"><TextIn value={h.eRawanna} onChange={(v) => setHd("eRawanna", v)} upper placeholder="ER…" /></F>
            {C && <F label="Royalty paid" hint={<button type="button" className="underline" onClick={() => setH((x) => ({ ...x, royalty: suggestRoyalty, dmft: Math.round((suggestRoyalty * S.dmftPct) / 100) }))}>Use {rs(suggestRoyalty)} ({rs(S.royaltyPerTonne)}/t)</button>}><NumIn value={h.royalty} onChange={(v) => setHd("royalty", v)} suffix="₹" /></F>}
            {C && <F label={`DMFT (${S.dmftPct}% of royalty)`}><NumIn value={h.dmft} onChange={(v) => setHd("dmft", v)} suffix="₹" /></F>}
            <F label="e-Way bill no."><TextIn value={h.ewayBill} onChange={(v) => setHd("ewayBill", v)} /></F>
          </Grid>
          {!h.eRawanna && <div className="mt-3"><Note tone="neg">No rawanna number. A vehicle stopped at a check-post without a valid rawanna can be asked to pay up to ten times the royalty, and the stone can be seized.</Note></div>}
        </Section>
      )}

      <Section title="Transport" aside={C ? <PerTonPick perTon={perTon} onChange={setPerTon} /> : undefined}>
        <Grid cols={3}>
          <F label="Vehicle no."><TextIn value={h.vehicleNo} onChange={(v) => setHd("vehicleNo", v)} upper placeholder="RJ 30 GA 4417" /></F>
          <F label="Driver"><TextIn value={h.driver} onChange={(v) => setHd("driver", v)} /></F>
          <F label="Driver mobile"><TextIn type="tel" value={h.driverPhone} onChange={(v) => setHd("driverPhone", v)} /></F>
          <F label="Transporter" span={3}><Sel value={h.transporterId} onChange={(v) => setHd("transporterId", v)} placeholder="Choose transporter" options={transporters.map((p) => ({ v: p.id, l: `${p.company} · ${p.city}` }))} /></F>
          {C && <F label={perTon ? "Freight per tonne" : "Freight (whole load)"} hint={h.freightIncl ? "Included in the price" : perTonHint(h.freight, tonnes, perTon)}><PerTonIn value={h.freight} onChange={(v) => setHd("freight", v)} tonnes={tonnes} perTon={perTon} disabled={h.freightIncl} /></F>}
          {C && <F label={perTon ? "Loading per tonne" : "Loading / crane"} hint={perTonHint(h.loading, tonnes, perTon)}><PerTonIn value={h.loading} onChange={(v) => setHd("loading", v)} tonnes={tonnes} perTon={perTon} /></F>}
          {C && <F label="Other charges"><NumIn value={h.otherCost} onChange={(v) => setHd("otherCost", v)} suffix="₹" /></F>}
        </Grid>
        {C && !imp && <label className="mt-3 flex items-start gap-2.5 text-[0.88rem]">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={h.freightIncl} onChange={(e) => setH((x) => ({ ...x, freightIncl: e.target.checked, freight: e.target.checked ? 0 : x.freight }))} />
          <span>No separate freight<span className="block text-[0.78rem] text-ink-3">Delivered price (FOR), or the supplier paid the truck.</span></span>
        </label>}
      </Section>

      <Section title="Where it is">
        {direct && <label className="mb-3 flex items-start gap-2.5 text-[0.88rem]">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={atJw} onChange={(e) => setAtJw(e.target.checked)} />
          <span>Directly at job worker<span className="block text-[0.78rem] text-ink-3">The truck unloads at the job worker. The blocks show under Job work → At job worker, not in a godown.</span></span>
        </label>}
        {toJw && (
          <div className="mb-4">
            <Grid cols={3}>
              <F label="Job worker *"><Sel value={jw.workerId} onChange={pickWorker} options={[...workers.map((p) => ({ v: p.id, l: `${p.company}${p.city ? ` · ${p.city}` : ""}` })), { v: "", l: "+ New job worker" }]} /></F>
              {!jw.workerId && <F label="New job worker's name *" hint="Other details later, in Masters → Job workers"><TextIn value={jw.newName} onChange={(v) => setJ({ newName: v })} placeholder="Rathi Stone Cutters" /></F>}
              <F label="Cutting charged"><Sel value={jw.basis} onChange={(v) => setJ({ basis: v as JwBasis })} options={[{ v: "sqft", l: "Per sq ft of good slabs" }, { v: "tonne", l: "Per tonne of block" }, { v: "lump", l: "Lump sum per block" }]} /></F>
              {moneyShown() && <F label={`Cutting rate *`}><NumIn value={jw.rate} onChange={(v) => setJ({ rate: v })} suffix={jw.basis === "sqft" ? "₹/sq ft" : jw.basis === "tonne" ? "₹/t" : "₹"} /></F>}
              <F label="Thickness"><Sel value={String(jw.thicknessMm)} onChange={(v) => setJ({ thicknessMm: Number(v) })} options={[...new Set([16, 17, 18, 20, 25, 30, jw.thicknessMm])].sort((a, b) => a - b).map((t) => ({ v: String(t), l: `${t} mm` }))} /></F>
              <F label="Finish"><Sel value={jw.finish} onChange={(v) => setJ({ finish: v })} options={FINISHES.map((x) => ({ v: x, l: x }))} /></F>
            </Grid>
            <div className="mt-3 text-sm font-medium">Job worker's block no. *</div>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
              {lines.map((x, i) => locked(x) ? null : <F key={x.id} label={x.no ? `Block ${x.no}` : `Block ${i + 1}`}><TextIn value={jwNo(x.id)} onChange={(v) => setJwNo(x.id, v)} upper placeholder="Their number" /></F>)}
            </div>
          </div>
        )}
        <Grid cols={3}>
          {!toJw && <F label="Godown *" hint={godowns(db).length ? "The blocks go into this godown as soon as you save" : "Add your godowns under Masters → Godowns first"}><Sel value={h.godown} onChange={(v) => setHd("godown", v)} placeholder="Choose godown" options={[...new Set([...godowns(db), h.godown])].filter(Boolean).map((g) => ({ v: g, l: g }))} /></F>}
          {!toJw && <FactoryField db={ctx.root} value={h} onChange={(v) => setH((x) => ({ ...x, ...v }))} onAddParty={ctx.edit("parties") ? (p) => ctx.update((d) => { d.parties.push(p); }) : undefined} />}
          <F label={toJw ? "Reached job worker on" : "Received on"}><TextIn type="date" value={h.receivedOn} onChange={(v) => setHd("receivedOn", v)} /></F>
          <F label="Weighbridge slip no."><TextIn value={h.weighSlip} onChange={(v) => setHd("weighSlip", v)} upper /></F>
          {!bill && <F label="Defects / damage" span={3}><Area value={h.defects} onChange={(v) => setHd("defects", v)} placeholder="Cracks, colour patches, veins, chipped corners" /></F>}
          <F label="Notes" span={3}><Area value={h.notes} onChange={(v) => setHd("notes", v)} /></F>
        </Grid>
      </Section>

      {C && (
        <Section title="Cost of this purchase">
          <div className="rounded-2xl bg-surface p-4 text-[0.9rem]">
            {([
              [imp ? "CIF and charges" : "Stone value", stone],
              ...(imp ? [] : [["Royalty + DMFT", h.royalty + h.dmft]]),
              ["Freight, loading, other", h.freight + h.loading + h.otherCost],
            ] as [string, number][]).map(([l, v]) => <div key={l} className="flex justify-between py-1 text-ink-2"><span>{l}</span><span className="num text-ink">{rs(v)}</span></div>)}
            <div className="mt-1 flex justify-between border-t border-surface-2 pt-2 font-semibold"><span>Total</span><span className="num">{rs(total)}</span></div>
            <div className="mt-1 flex justify-between text-ink-2"><span>Per tonne ({nt(tonnes)} t {lines.some((x) => x.received) ? "received" : "billed"})</span><span className="num">{tonnes ? rs(total / tonnes) : "—"}</span></div>
            {tonnes > 0 && <div className="mt-1 flex justify-between text-[0.82rem] text-ink-3"><span>Block · freight · loading per tonne</span><span className="num">{rs(stone / tonnes)} · {rs(h.freight / tonnes)} · {rs(h.loading / tonnes)}</span></div>}
            {lines.length > 1 && <p className="mt-2 text-[0.8rem] text-ink-3">{imp ? "CIF, charges" : "Royalty"}, freight and loading are split over the blocks by weight: {lines.map((x, i) => `${nos[i] || "?"} ${n2(r2(weights[i]))} t`).join(", ")}.</p>}
          </div>
        </Section>
      )}
      {newSup && <PartyForm initial={newSup} can inUse={false} onClose={() => setNewSup(null)} onDelete={() => setNewSup(null)}
        onSave={(p) => {
          update((d) => { d.parties.push(p); });
          setNewSup(null);
          // Saved as the other type (e.g. switched to Import from a domestic bill): reopen the bill as that type.
          if (!!p.intl !== imp) pickSupplier(OTHER + p.id, p);
          else { pickSupplier(p.id, p); ctx.say(`${p.company} added to suppliers`, "good"); }
        }} />}
    </Drawer>
  );
}

