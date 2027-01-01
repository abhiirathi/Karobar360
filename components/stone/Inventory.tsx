"use client";
import { blockWhy, deleteLot, lotWhy } from "@/lib/stone/remove";
import { Key } from "./Shortcuts";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ArrowRightLeft, Bookmark, ClipboardCheck, Factory, Images, Layers, Pencil, Plus, QrCode, SlidersHorizontal, Truck, TriangleAlert, Undo2, Upload } from "lucide-react";
import { lineValue, lineEarned, baseCost, blockCost, cbm, daysSince, dmy, lakh, n0, n2, perTonne, purchaseValue, rs, rs2, today, nt } from "@/lib/stone/calc";
import { IN_STOCK, blockIn, godowns, inTransit, readyToProcess, unitBlocks, whereIs } from "@/lib/stone/godowns";
import IssueButton from "./IssueButton";
import ExportMenu from "./ExportMenu";
import StockImport, { canImportStock } from "./StockImport";
import { FactoryStats } from "./Factory";
import { factoryKey, factoryName } from "@/lib/stone/factories";
import { downloadXlsx } from "@/lib/stone/sheetExport";
import { downloadPdf } from "@/lib/stone/sheetPdf";
import { blocksSheet, factorySheet, lotsSheet, slabsSheet } from "@/lib/stone/stockSheets";
import { lotCost, lotUnit, storesPerSqft, storesShare } from "@/lib/stone/costing";
import { blockFullCost, lotLines, processLines } from "@/lib/stone/breakup";
import { firmName, firmOf, journey } from "@/lib/stone/firms";
import { allSlabs, slabCount } from "@/lib/stone/slabs";
import { setLotSqft } from "@/lib/stone/jobout";
import { freeCount, freeSqft, heldFor, reservations, reservedCount, reservedSqft } from "@/lib/stone/reserve";
import type { Block, BlockStatus, MineCost, Reservation, SlabLot } from "@/lib/stone/types";
import { ReserveForm, ReservedList } from "./Reserved";
import type { Ctx } from "./StoneApp";
import { jwOutOn } from "@/lib/stone/modules";
import BlockForm, { STATUS_LABEL, type BlockMode } from "./BlockForm";
import QrLabels from "./QrLabels";
import TransferForm from "./Transfer";
import Dispatch, { canDispatch } from "./Dispatch";
import FlowStrip from "./FlowStrip";
import { defaultMineFirm, firmStage, hasDistribution, lotTargets, quarryDb } from "@/lib/stone/flow";
import SlabsView from "./Slabs";
import Catalogue from "./CatalogueShare";
import { LotForm } from "./Depot";
import { blockNames, lotAliases, lotNames } from "@/lib/stone/aliases";
import { Aka } from "./Aliases";
import { MoveForm } from "./Unit";
import AddSlabs, { canAddSlabs } from "./AddSlabs";
import AddBlock, { canAddBlock } from "./AddBlock";
import { isDirectBlock, type DirectBlock } from "@/lib/stone/directblock";
import { isDirect, lotTonnes, type DirectLot } from "@/lib/stone/directlot";
import { CostForm, MineCostList, MinePerTonne, MineStats } from "./Mines";
import { fileSrc } from "./files";
import LotsForm from "./LotsForm";
import Gallery from "./Gallery";
import PhotoFind from "./PhotoFind";
import CutPlanner from "./CutPlanner";
import { AdjustForm, CountList } from "./StockCount";
import { countsOf } from "@/lib/stone/stockcount";
import { Badge, Drawer, F, Note, Seg, Sel, Stat, Table, TextIn, setUrlTab, type Col, Filter, DelButton, sizeText, useDimUnit, usePhone } from "./ui";
import { canBeDefective, defectEntry, markDefective, sharers, undoDamage } from "@/lib/stone/defective";

export default function Inventory({ ctx, page }: { ctx: Ctx; page: "blocks" | "slabs" | "gallery" | "find" | "cutplan" }) {
  return page === "gallery" ? <Gallery ctx={ctx} /> : page === "find" ? <PhotoFind ctx={ctx} /> : page === "cutplan" ? <CutPlanner ctx={ctx} /> : page === "slabs" ? <SlabInventory ctx={ctx} /> : <BlockInventory ctx={ctx} />;
}

// ─── Blocks ───

type BTab = "blocks" | "costs" | "pertonne";
type BStatus = "stock" | "processing" | "processed" | "sold" | "all";
const IN: Record<BStatus, BlockStatus[] | null> = { stock: IN_STOCK, processing: ["processing"], processed: ["processed"], sold: ["sold"], all: null };

function BlockInventory({ ctx }: { ctx: Ctx }) {
  const { db, update } = ctx;
  const C = ctx.costs;
  const quarryOn = ctx.mods.quarry && ctx.can("quarry") !== "none";
  const phone = usePhone();
  // The month by month cost sheet is too wide for a phone.
  const tabs: BTab[] = ["blocks", ...(quarryOn && C ? (phone && ctx.sub !== "pertonne" ? (["costs"] as BTab[]) : (["costs", "pertonne"] as BTab[])) : [])];
  const [tabRaw, setTab] = useState<BTab>((ctx.sub as BTab) || "blocks");
  const tab = tabs.includes(tabRaw) ? tabRaw : "blocks";
  const [status, setStatus] = useState<BStatus>("stock");
  const [gd, setGd] = useState("");
  // Blocks of one factory only; "" is the blocks with no factory name.
  const [facRaw, setFac] = useState<string | null>(null);
  const seen = useRef<Block[]>([]);
  // A scanned label can open the lots form for its block ("lots:<block id>")
  const [lotsFor, setLotsFor] = useState<string | null>(ctx.sub.startsWith("lots:") ? ctx.sub.slice(5) : null);
  useEffect(() => { if (ctx.sub.startsWith("lots:")) setUrlTab("blocks"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState<Block | null>(() => (ctx.sub.startsWith("blocks:open:") ? db.blocks.find((b) => b.id === ctx.sub.slice(12)) ?? null : null));
  useEffect(() => { if (ctx.sub.startsWith("blocks:open:")) setUrlTab("blocks"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [form, setForm] = useState<{ b: Block | null; mode: BlockMode } | null>(() => (ctx.sub === "blocks:own" && ctx.mods.quarry && ctx.edit("quarry") ? { b: null, mode: "own" } : null));
  const [labels, setLabels] = useState(false);
  const canAdd = canAddBlock(ctx);
  // `n` gives "Save and add another" a fresh form each time.
  const [add, setAdd] = useState<{ n: number; keep?: DirectBlock } | null>(canAdd && ctx.sub === "blocks:add" ? { n: 0 } : null);
  useEffect(() => { if (ctx.sub === "blocks:add" || ctx.sub === "blocks:own") setUrlTab("blocks"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const canImport = canImportStock(ctx, "blocks");
  const [importing, setImporting] = useState(canImport && ctx.sub === "blocks:import");
  useEffect(() => { if (ctx.sub === "blocks:import") setUrlTab("blocks"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [send, setSend] = useState<Block | null>(null);
  const [cost, setCost] = useState<MineCost | "new" | null>(null);
  const [defect, setDefect] = useState<Block | null>(null);
  // Marking a block defective is an edit of that block: quarry blocks need Quarry, the rest Blocks.
  const canDefect = (b: Block) => canBeDefective(b) && (b.source === "own_mine" && b.status === "at_mine" ? ctx.edit("quarry") : ctx.edit("blocks"));
  const anyDefect = ctx.edit("blocks") || ctx.edit("quarry");
  const party = (id: string) => ctx.root.parties.find((p) => p.id === id);

  const stock = db.blocks.filter((b) => IN.stock!.includes(b.status));
  const fac = facRaw !== null && status === "stock" && stock.some((b) => factoryKey(ctx.root, b) === facRaw) ? facRaw : null;
  const blocks = db.blocks.filter((b) => (!IN[status] || IN[status]!.includes(b.status)) && (!gd || status !== "stock" || (b.status === "godown" && b.godown === gd)) && (fac === null || factoryKey(ctx.root, b) === fac));
  const canEditBlock = (b: Block) => (b.source === "own_mine" ? ctx.edit("quarry") : ctx.edit("blocks"));
  const exportName = `sankhyaos-blocks-${today()}`;
  const exportSub = () => [{ stock: "In stock", processing: "Processing", processed: "Processed", sold: "Sold", all: "All blocks" }[status], fac === null ? "" : (stock.map((b) => [factoryKey(ctx.root, b), factoryName(ctx.root, b)]).find(([k]) => k === fac)?.[1] || "No factory name"), status === "stock" ? gd : "", `${seen.current.length} blocks`].filter(Boolean).join(" · ");
  const ub = unitBlocks(db); // same figures as Manufacturing unit → Production floor
  // Distribution only holds and sells blocks: its cards leave out sawing.
  const dist = ctx.firm ? firmStage(ctx.firm) === 2 : !ctx.mods.quarry && !ctx.mods.processing;
  const held = db.blocks.filter((b) => b.status === "godown"), away = db.blocks.filter((b) => b.status === "processing");
  const count = (k: BStatus) => db.blocks.filter((b) => IN[k]!.includes(b.status)).length;
  const gds = [...new Set([...godowns(db), ...stock.filter((b) => b.status === "godown" && b.godown).map((b) => b.godown!)])];
  const canProcess = ctx.mods.processing && ctx.edit("processing");
  // A block at the quarry is dispatched: to our unit, to an outside unit for job work, or sold as a block.
  const canSend = canDispatch(ctx);
  const sendable = (b: Block) => canSend && b.status === "at_mine";
  const lotsOf = (b: Block) => db.lots.filter((l) => l.blockId === b.id);
  // Only a block received and weighed at the unit goes to the saw: costing runs on its real weight.
  const issue = (b: Block) => {
    if (!readyToProcess(b)) { ctx.say(`${b.no} is in transit. Enter its received date and net weight first.`, "neg"); return; }
    update((d) => { const x = d.blocks.find((y) => y.id === b.id); if (x) { x.status = "processing"; x.processOn = today(); } });
    ctx.say(`${b.no} issued for processing`, "good");
  };
  const unissue = (b: Block) => update((d) => { const x = d.blocks.find((y) => y.id === b.id); if (x) { x.status = "godown"; x.processOn = ""; } });
  const from = (b: Block) => (b.source === "own_mine" ? b.mine || "Own quarry" : party(b.supplierId)?.company ?? (b.source === "import" ? b.mine || "Import" : b.mine || "—"));

  const cols: Col<Block>[] = [
    { key: "no", label: "Block no.", render: (b) => <span className="font-medium">{b.no}</span>, sort: (b) => b.no },
    { key: "q", label: "Quality", render: (b) => <div>{b.variety}<Aka names={b.aliases} /></div>, sort: (b) => b.variety },
    { key: "od", label: "Date", render: (b) => <div><div className="num whitespace-nowrap">{dmy(b.date)}</div><div className="text-[0.8rem] text-ink-3">{b.source === "own_mine" ? "extracted" : isDirectBlock(b) ? "added" : "billed"}</div></div>, sort: (b) => b.date },
    { key: "rd", label: "Received", render: (b) => b.receivedOn ? <span className="num whitespace-nowrap">{dmy(b.receivedOn)}</span> : <span className="text-ink-3">—</span>, sort: (b) => b.receivedOn || "" },
    { key: "s", label: "Supplier", render: (b) => from(b), sort: (b) => from(b) },
    { key: "t", label: "Weight", align: "right", render: (b) => (b.tonnes ? `${nt(b.tonnes)} t` : <span className="text-ink-3">{nt(b.billedTonnes)} t {b.source === "own_mine" || isDirectBlock(b) ? "est." : "billed"}</span>), sort: (b) => b.tonnes || b.billedTonnes },
    ...(C ? [{ key: "c", label: "Cost till now ₹/t", align: "right" as const, render: (b: Block) => { const t = b.tonnes || b.billedTonnes; return isDirectBlock(b) && !blockCost(b) ? <span className="text-ink-3">Not set</span> : t ? rs(blockFullCost(ctx.root, b) / t) : "—"; }, sort: (b: Block) => { const t = b.tonnes || b.billedTonnes; return t ? blockFullCost(ctx.root, b) / t : 0; } }] : []),
    { key: "w", label: status === "processed" ? "Lots" : status === "processing" ? "Issued" : "Where", render: (b) => {
      if (b.status === "processed") { const ls = lotsOf(b); return <span>{ls.length} lot{ls.length === 1 ? "" : "s"} · {n0(ls.reduce((a, l) => a + l.sqft, 0))} sq ft</span>; }
      if (b.status === "processing") return <span>{b.processOn ? `${dmy(b.processOn)} · ${daysSince(b.processOn)} d` : "Processing"}</span>;
      return <><Badge tone={b.status === "written_off" ? "neg" : b.status === "sold" ? "good" : "plain"}>{whereIs(b)}</Badge>{b.factory && b.status !== "sold" && <span title={factoryName(ctx.root, b)} className="notranslate mt-0.5 block max-w-[11rem] truncate text-[0.8rem] text-ink-3">{factoryName(ctx.root, b)}</span>}</>;
    } },
    ...(canProcess || canSend || anyDefect ? [{ key: "a", label: "", render: (b: Block) => (
      <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
        {sendable(b) && <button className="btn btn-quiet btn-sm" onClick={() => setSend(b)}><Truck size={13} />Dispatch</button>}
        {readyToProcess(b) && canProcess && <IssueButton no={b.no} onIssue={() => issue(b)} />}
        {b.status === "processing" && canProcess && <>{!lotsOf(b).length && <button className="btn btn-quiet btn-sm !px-2" title="Back to the godown" aria-label="Back to the godown" onClick={() => unissue(b)}><Undo2 size={13} /></button>}<button className="btn btn-primary btn-sm" onClick={() => setLotsFor(b.id)}><Layers size={13} />Create lots</button></>}
        {b.status === "processed" && canProcess && <button className="btn btn-quiet btn-sm" onClick={() => setLotsFor(b.id)}>Lots</button>}
        {canDefect(b) && <button className="btn btn-quiet btn-sm !px-2 max-lg:hidden" title="Mark defective: its cost is shared by the other blocks in stock" aria-label="Mark defective" onClick={() => setDefect(b)}><TriangleAlert size={15} /></button>}
      </div>
    ) }] : []),
  ];

  const save = (b: Block) => {
    // Entered from the group view, a quarry block belongs to the mine, not to whichever firm happens to be first.
    if (!ctx.firm && ctx.firms.length > 1 && b.source === "own_mine" && !b.firmId && !db.blocks.some((x) => x.id === b.id)) b = { ...b, firmId: defaultMineFirm(ctx.root.settings) || undefined };
    update((d) => { const i = d.blocks.findIndex((x) => x.id === b.id); if (i >= 0) d.blocks[i] = b; else d.blocks.push(b); });
    setForm(null);
    return b;
  };

  if (importing) return <StockImport ctx={ctx} kind="blocks" onClose={() => setImporting(false)} />;
  if (lotsFor !== null) return <LotsForm ctx={ctx} blockId={lotsFor || undefined} onClose={(id) => { setLotsFor(null); if (id) setStatus("processed"); }} />;
  if (add) return <AddBlock key={add.n} ctx={ctx} keep={add.keep} onAgain={(keep) => setAdd({ n: add.n + 1, keep })} onClose={() => setAdd(null)} />;

  return (
    <div>
      <FlowStrip ctx={ctx} here={ctx.firm ? (firmStage(ctx.firm) === 0 ? "mine" : firmStage(ctx.firm) === 1 ? "unit" : "dist") : null} />
      {dist ? (
        <div className="stats grid grid-cols-2 lg:gap-3">
          <Stat label="Blocks in stock" value={`${held.length} · ${n0(held.reduce((a, b) => a + (b.tonnes || b.billedTonnes), 0))} t`} sub={gds.length > 1 ? gds.map((g) => `${g}: ${held.filter((b) => b.godown === g).length}`).join(" · ") : `${new Set(held.map((b) => b.variety)).size} qualities`} />
          {C ? <Stat label="Blocks at cost" value={lakh(held.reduce((a, b) => a + blockCost(b), 0))} sub={away.length ? `Not counting ${away.length} at a job worker (${lakh(away.reduce((a, b) => a + blockCost(b), 0))})` : "Stone, royalty, freight and damage"} /> : <Stat label="Qualities in stock" value={`${new Set(held.map((b) => b.variety)).size}`} />}
        </div>
      ) : quarryOn && C ? <MineStats ctx={ctx} /> : (
        <div className="stats grid grid-cols-2 lg:grid-cols-4 lg:gap-3">
          <Stat label="Blocks at the unit" value={`${ub.blocks.length} · ${n0(ub.tonnes)} t`} sub={[gds.length > 1 ? gds.map((g) => `${g} ${ub.blocks.filter((b) => b.status === "godown" && b.godown === g).length}`).join(" · ") : `${new Set(ub.blocks.map((b) => b.variety)).size} qualities`, ub.transit.length ? `${ub.transit.length} in transit` : ""].filter(Boolean).join(" · ")} />
          {C ? <Stat label="Blocks at cost" value={lakh(ub.cost)} sub="In godowns and on the saw: stone, royalty, freight, damage" /> : <Stat label="Qualities at the unit" value={`${new Set(ub.blocks.map((b) => b.variety)).size}`} />}
          <Stat label="Processing" value={`${count("processing")}`} sub={`${n0(db.blocks.filter((b) => b.status === "processing").reduce((a, b) => a + (b.tonnes || b.billedTonnes), 0))} t on the saws`} tone={count("processing") ? "warn" : undefined} />
          <Stat label="Processed · sold as block" value={`${count("processed")} · ${count("sold")}`} sub={`${db.blocks.filter((b) => b.status === "written_off").length} written off`} />
        </div>
      )}

      {tab === "blocks" && <FactoryStats db={ctx.root} blocks={db.blocks} value={fac} onChange={(v) => { setFac(v); if (v !== null) { setStatus("stock"); setGd(""); } }} />}

      <div className="mt-4 flex flex-wrap items-center gap-2 lg:mt-8 lg:gap-3">
        {tabs.length > 1 && <Seg tour="tabs" value={tab} onChange={setTab} tabs={[{ key: "blocks", label: "Blocks", count: db.blocks.length }, { key: "costs", label: "Extraction costs", count: db.mineCosts.length }, ...(tabs.includes("pertonne") ? [{ key: "pertonne" as BTab, label: "Cost per tonne" }] : [])]} />}
        {tab === "blocks" && <Filter label="Show" value={status} onChange={setStatus} options={([
          { key: "stock", label: "In stock", count: stock.length },
          ...(ctx.mods.processing || jwOutOn(ctx.mods) ? [{ key: "processing", label: jwOutOn(ctx.mods) && !ctx.mods.processing ? "At job worker" : "Processing", count: count("processing") }, { key: "processed", label: "Processed", count: count("processed") }] : []),
          { key: "sold", label: "Sold", count: count("sold") },
          { key: "all", label: "All", count: db.blocks.length },
        ] as { key: BStatus; label: string; count: number }[])} />}
        {tab === "blocks" && status === "stock" && gds.length > 1 && (ctx.mods.processing || ctx.mods.buyBlocks || ctx.mods.imports) && <Filter label="Godown" value={gd} onChange={setGd} options={[{ key: "", label: "All", count: stock.length }, ...gds.map((g) => ({ key: g, label: g, count: stock.filter((b) => b.status === "godown" && b.godown === g).length }))]} />}
        <div className="ml-auto flex flex-wrap gap-2">
          {tab === "blocks" && canImport && <button data-tour="import" className="btn btn-quiet btn-sm max-lg:hidden" onClick={() => setImporting(true)}><Upload size={15} />Import from Excel</button>}
          {tab === "blocks" && !phone && blocks.length > 0 && <ExportMenu label="Export Excel / PDF" items={[
            { label: "Excel (.xlsx)", run: () => downloadXlsx(exportName, [blocksSheet(ctx.root, seen.current, C), ...(status === "stock" ? [factorySheet(ctx.root, seen.current)] : [])]) },
            { label: "PDF", run: () => downloadPdf(exportName, blocksSheet(ctx.root, seen.current, C), { company: ctx.firm?.name || ctx.root.settings.company, title: "Blocks", sub: exportSub() }) },
          ]} />}
          {tab === "blocks" && ctx.mode !== "offline" && <button className="btn btn-quiet btn-sm max-lg:hidden" onClick={() => setLabels(true)}><QrCode size={15} />QR labels</button>}
          {tab === "blocks" && canProcess && <button data-tour="add-lots" className="btn btn-primary btn-sm max-lg:hidden" onClick={() => setLotsFor("")}><Layers size={15} />Create lots</button>}
          {tab === "blocks" && quarryOn && ctx.edit("quarry") && <button data-tour="add-own" className="btn btn-primary btn-sm max-lg:hidden" onClick={() => setForm({ b: null, mode: "own" })}><Plus size={15} />Block extracted</button>}
          {tab === "blocks" && canAdd && <button data-tour="add-block" className={`btn btn-sm ${canProcess || quarryOn ? "btn-quiet max-lg:hidden" : "btn-primary"}`} onClick={() => setAdd({ n: 0 })}><Plus size={15} />Create new block</button>}
          {tab !== "blocks" && ctx.edit("quarry") && <button className="btn btn-primary btn-sm" onClick={() => setCost("new")}><Plus size={15} />Extraction cost</button>}
        </div>
      </div>

      <div className="mt-4">
        {tab === "blocks" && (
          <>
            <Table card={{ title: "no", side: "t", facts: ["q", "w"], foot: "a" }} rows={[...blocks].reverse()} cols={cols} onRow={setOpen} seen={seen} edit={ctx.edit("blocks") || ctx.edit("quarry") ? (b) => setForm({ b, mode: "edit" }) : undefined} canEdit={canEditBlock} search={(b) => `${b.no} ${blockNames(b)} ${from(b)} ${b.vehicleNo} ${b.eRawanna} ${factoryName(ctx.root, b)}`} del={ctx.admin ? { name: (b) => `block ${b.no}`, why: (b) => blockWhy(ctx.root, b), onYes: (b) => { update((d) => { d.blocks = d.blocks.filter((x) => x.id !== b.id); }); ctx.say(`Block ${b.no} deleted`, "good"); } } : undefined} empty={status === "stock" ? "No blocks in stock. Bought and imported blocks are entered under Purchases." : status === "processing" ? "No block is being processed. Click Processing on a block in stock when it goes to the saw." : status === "processed" ? "No processed blocks yet. They show here once their lots are created." : "No blocks here."} />
            {(ctx.mods.buyBlocks || ctx.mods.imports || ctx.mods.processing) && <p className="mt-2 text-[0.8rem] text-ink-3 max-lg:hidden">Click a block to see its full history and costs. Bought and imported blocks are entered under <button data-tour="to-purchases" className="underline" onClick={() => ctx.go("purchases")}>Purchases</button>.</p>}
          </>
        )}
        {tab === "costs" && <MineCostList ctx={ctx} onOpen={setCost} />}
        {tab === "pertonne" && <MinePerTonne ctx={ctx} />}
      </div>

      {open && <BlockHistory ctx={ctx} block={db.blocks.find((x) => x.id === open.id) ?? open} onLots={canProcess ? (b) => { setOpen(null); setLotsFor(b.id); } : undefined} onClose={() => setOpen(null)} onEdit={(b) => { setOpen(null); setForm({ b, mode: "edit" }); }} onSend={sendable(open) ? (b) => { setOpen(null); setSend(b); } : undefined} />}
      {form && <BlockForm onAddParty={ctx.edit("parties") ? (p) => ctx.update((d) => { d.parties.push(p); }) : undefined} costs={C} db={db} group={ctx.root} rateDb={quarryDb(ctx.root, db, ctx.firm?.id ?? null)} firms={!ctx.firm && ctx.firms.length > 1 ? ctx.firms : undefined} initial={form.b?.id ? form.b : null} mode={form.mode} key={form.b?.id ?? form.mode} onClose={() => setForm(null)} onSave={save}
        onSaveSend={form.mode === "own" && canSend ? (b) => setSend(save(b)) : undefined} onDelete={ctx.admin ? (id) => { update((d) => { d.blocks = d.blocks.filter((x) => x.id !== id); }); setForm(null); } : undefined} />}
      {labels && <QrLabels ctx={ctx} blocks={blocks} onClose={() => setLabels(false)} />}
      {send && <Dispatch ctx={ctx} block={send} onClose={() => setSend(null)} />}
      {cost && <CostForm ctx={ctx} initial={cost === "new" ? null : cost} onClose={() => setCost(null)} />}
      {defect && <DefectiveForm ctx={ctx} block={defect} onClose={() => setDefect(null)} />}
    </div>
  );
}

/** Marks a block in stock defective: it is written off and its cost is shared equally by the other blocks in stock. */
function DefectiveForm({ ctx, block: b, onClose }: { ctx: Ctx; block: Block; onClose: () => void }) {
  const C = ctx.costs;
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(today());
  const others = sharers(ctx.db, b, ctx.root.settings);
  const cost = blockCost(b);
  const where = b.status === "at_mine" ? "at the quarry" : "in the godowns";
  const save = () => {
    ctx.update((d) => markDefective(d, b.id, others.map((x) => x.id), reason, date));
    ctx.say(`${b.no} marked defective; its cost is shared by ${others.length} block${others.length === 1 ? "" : "s"}`, "good");
    onClose();
  };
  return (
    <Drawer open title={`Mark block ${b.no} defective`} sub={`${b.variety} · ${nt(b.tonnes || b.billedTonnes)} t`} onClose={onClose}
      footer={<><button className="btn btn-primary" disabled={!others.length} onClick={save}><TriangleAlert size={14} />Mark defective</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button></>}>
      <div className="space-y-4">
        <F label="What is wrong"><TextIn value={reason} onChange={setReason} placeholder="Crack, colour patch, hollow…" /></F>
        <F label="Date"><TextIn type="date" value={date} onChange={(v) => setDate(v || today())} /></F>
        {others.length ? (
          <Note>
            The block is written off and leaves stock. {C ? <>Its cost of <b>{rs(cost)}</b> is shared equally by the <b>{others.length}</b> other block{others.length === 1 ? "" : "s"} {where}: <b>{rs(cost / others.length)}</b> each.</> : <>Its cost is shared equally by the <b>{others.length}</b> other block{others.length === 1 ? "" : "s"} {where}.</>}
          </Note>
        ) : <Note tone="neg">There is no other block {where} to take its cost.</Note>}
        {others.length > 0 && (
          <div>
            <div className="mb-1.5 text-[0.84rem] text-ink-3">Blocks that share the cost</div>
            <div className="flex flex-wrap gap-1.5">{others.map((x) => <Badge key={x.id}>{x.no}</Badge>)}</div>
          </div>
        )}
        <p className="text-[0.8rem] text-ink-3">Changed your mind? Open the block from the list (Show: All) and press Not defective.</p>
      </div>
    </Drawer>
  );
}

const Line = ({ l, v, strong }: { l: string; v: string; strong?: boolean }) => (
  <div className={`flex justify-between gap-4 py-1 ${strong ? "mt-1 border-t border-surface-2 pt-2 font-semibold" : "text-ink-2"}`}><span>{l}</span><span className="num text-right text-ink">{v}</span></div>
);
const Fact = ({ l, v }: { l: string; v: ReactNode }) => (
  <div><div className="text-[0.76rem] text-ink-3">{l}</div><div className="mt-0.5">{v || <span className="text-ink-3">—</span>}</div></div>
);

/** Everything about one block: where it came from, every cost on it, and each step it went through. */
function BlockHistory({ ctx, block: b, onClose, onEdit, onSend, onLots }: { ctx: Ctx; block: Block; onClose: () => void; onEdit: (b: Block) => void; onSend?: (b: Block) => void; onLots?: (b: Block) => void }) {
  const [dimU] = useDimUnit();
  const C = ctx.costs;
  const party = (id: string) => ctx.root.parties.find((p) => p.id === id);
  const t = b.tonnes || b.billedTonnes;
  const total = blockCost(b);
  const proc = processLines(ctx.root, b);
  const full = total + proc.reduce((a, x) => a + x.amount, 0);
  const imp = b.imp || null;
  const steps = journey(ctx.root, b.no)?.steps ?? [];
  const lots = ctx.root.lots.filter((l) => l.blockId === b.id);
  const canEdit = b.source === "own_mine" ? ctx.edit("quarry") : ctx.edit("blocks");
  const defect = b.status === "written_off" ? defectEntry(ctx.db, b.id) : undefined;
  const notDefective = () => { if (!defect) return; ctx.update((d) => undoDamage(d, defect)); ctx.say(`${b.no} is back in stock; its cost came off the other blocks`, "good"); };
  return (
    <Drawer open wide title={`Block ${b.no}`} sub={`${b.variety} · ${STATUS_LABEL[b.status]}${ctx.firms.length > 1 ? ` · ${firmName(ctx.root.settings, firmOf(b, ctx.root.settings))}` : ""}`} onClose={onClose}
      footer={<>{onLots && (b.status === "processing" || b.status === "processed") && <button className="btn btn-primary" onClick={() => onLots(b)}><Layers size={14} />{b.status === "processing" ? "Create lots" : "Lots"}</button>}{canEdit && <button className={`btn ${onLots && (b.status === "processing" || b.status === "processed") ? "btn-quiet" : "btn-primary"}`} onClick={() => onEdit(b)}><Pencil size={14} />Edit block</button>}<button className="btn btn-quiet" onClick={onClose}>Close</button>{defect && canEdit && <button className="btn btn-quiet btn-sm ml-auto" onClick={notDefective}><Undo2 size={14} />Not defective</button>}{onSend && b.status === "at_mine" && <button className="btn btn-primary btn-sm ml-auto" onClick={() => onSend(b)}><Truck size={14} />Dispatch block</button>}</>}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl bg-surface p-4 text-[0.9rem] sm:grid-cols-3 sm:gap-x-6">
        <Fact l="Date" v={dmy(b.date)} />
        <Fact l={b.source === "own_mine" ? "Own quarry" : b.source === "import" ? "Imported from" : "Supplier"} v={b.source === "own_mine" ? b.mine : party(b.supplierId)?.company ?? b.mine} />
        <Fact l={b.source === "import" ? "BL no." : "Mine"} v={b.source === "import" ? imp?.blNo : b.source === "own_mine" ? b.leaseNo : b.mine} />
        <Fact l="Bill no." v={b.invoiceNo} />
        <Fact l="Vehicle no." v={b.vehicleNo} />
        <Fact l="Driver" v={[b.driver, b.driverPhone].filter(Boolean).join(" · ")} />
        <Fact l="Transporter" v={party(b.transporterId)?.company} />
        <Fact l="e-Rawanna" v={b.source === "import" ? "Not needed" : b.eRawanna || (isDirectBlock(b) ? "" : <span className="text-neg">Not on record</span>)} />
        <Fact l="e-Way bill" v={b.ewayBill} />
        <Fact l="Size" v={b.l ? `${sizeText([b.l, b.w, b.h], dimU)} · ${n2(cbm(b))} CBM` : ""} />
        <Fact l={isDirectBlock(b) ? "Weight" : "Billed · received"} v={isDirectBlock(b) ? (b.tonnes ? `${nt(b.tonnes)} t` : `${nt(b.billedTonnes)} t (worked out from size)`) : `${nt(b.billedTonnes)} t · ${b.tonnes ? `${nt(b.tonnes)} t` : "not yet"}`} />
        <Fact l="Received on" v={b.receivedOn ? `${dmy(b.receivedOn)}${b.weighSlip ? ` · slip ${b.weighSlip}` : ""}` : ""} />
        <Fact l="Stone · grade" v={`${b.stoneType[0].toUpperCase() + b.stoneType.slice(1)} · ${b.grade}`} />
        <Fact l="Where" v={b.status === "godown" ? b.godown || "Godown" : `${STATUS_LABEL[b.status]}${b.processOn && b.status === "processing" ? ` since ${dmy(b.processOn)}` : ""}`} />
        {b.factory && <Fact l="Factory" v={<span className="notranslate">{factoryName(ctx.root, b)}</span>} />}
        {!!b.aliases?.length && <div className="col-span-2"><Fact l="Alias names" v={<span className="notranslate">{b.aliases.join(", ")}</span>} /></div>}
        {b.defects && <div className="col-span-2"><Fact l="Defects" v={b.defects} /></div>}
      </div>
      {defect && <div className="mt-3"><Note tone="neg">Marked defective on {dmy(defect.date)}.{C ? ` Its cost of ${rs(defect.lines[0]?.loss ?? 0)} was shared equally by ${defect.spreadIds.length} block${defect.spreadIds.length === 1 ? "" : "s"}.` : ` Its cost was shared equally by ${defect.spreadIds.length} block${defect.spreadIds.length === 1 ? "" : "s"}.`}</Note></div>}

      {C && (
        <div className="mt-5">
          <div className="mb-2 font-semibold">Cost till now</div>
          {isDirectBlock(b) && !total && <p className="mb-2 text-[0.84rem] text-ink-3">No cost price yet. Add it from Edit block to see margins.</p>}
          <div className="rounded-2xl bg-surface p-4 text-[0.9rem]">
            {b.source === "import" ? (
              imp ? <>
                <Line l="Share of CIF and charges" v={rs(b.importCost)} />
                <p className="pb-1 text-[0.78rem] text-ink-3">Whole bill: CIF {rs(imp.cif)}{imp.charges.map((c) => ` · ${c.label} ${rs(c.amount)}${c.note ? ` (${c.note})` : ""}`).join("")}</p>
              </> : <Line l="Landed import cost" v={rs(b.importCost)} />
            ) : <Line l={b.source === "own_mine" ? `Extraction (${rs(b.rate)}/t)` : `Stone value (${rs(b.rate)}/${b.rateBasis === "cbm" ? "CBM" : "t"})`} v={rs(purchaseValue(b))} />}
            {b.source !== "import" && <Line l="Royalty + DMFT" v={rs(b.royalty + b.dmft)} />}
            <Line l="Freight" v={rs(b.freight)} />
            <Line l="Loading / crane" v={rs(b.loading)} />
            {b.otherCost > 0 && <Line l="Other charges" v={rs(b.otherCost)} />}
            {b.damageAlloc > 0 && <Line l="Share of damaged / defective blocks" v={rs(b.damageAlloc)} />}
            <Line l="Total" v={rs(total)} strong />
            <Line l="Per tonne · per CBM" v={`${t ? rs(total / t) : "—"} · ${cbm(b) ? rs(total / cbm(b)) : "—"}`} />
            {b.damageAlloc > 0 && <p className="mt-1 text-[0.78rem] text-ink-3">Without damage share: {rs(baseCost(b))}.</p>}
            {proc.length > 0 && <>
              <div className="mt-3 border-t border-surface-2 pt-2 text-[0.8rem] font-medium text-ink-2">Processing</div>
              {proc.map((x, i) => <Line key={i} l={x.label} v={rs(x.amount)} />)}
              {b.jw?.basis === "sqft" && !b.jw.inwards.length && <p className="pb-1 text-[0.78rem] text-ink-3">Cutting is charged per sq ft of good slabs, so it counts once slabs come back.</p>}
              <Line l="Total with processing" v={rs(full)} strong />
              <Line l="Per tonne · per CBM" v={`${t ? rs(full / t) : "—"} · ${cbm(b) ? rs(full / cbm(b)) : "—"}`} />
            </>}
          </div>
        </div>
      )}

      {lots.length > 0 && (
        <div className="mt-5">
          <div className="mb-2 font-semibold">Slabs from this block</div>
          <ul className="space-y-1.5">
            {lots.map((l) => <li key={l.id} className="flex flex-wrap justify-between gap-2 rounded-xl bg-surface px-3 py-2 text-[0.88rem]"><span><b>Lot {l.lotNo}</b> · {l.thicknessMm} mm {l.finish}</span><span className="text-ink-2">{slabCount(l)} slabs · {n2(l.available)} of {n2(l.sqft)} sq ft in stock</span></li>)}
          </ul>
        </div>
      )}

      {steps.length > 0 && (
        <div className="mt-5">
          <div className="mb-2 font-semibold">History</div>
          <ol className="relative space-y-3 border-l border-surface-3 pl-5">
            {steps.map((s, i) => (
              <li key={i} className="relative">
                <span className={`absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full ${s.tone === "sale" ? "bg-accent" : s.tone === "move" ? "bg-warn" : s.tone === "cut" ? "bg-ink" : "bg-ink-3"}`} />
                <div className="text-[0.78rem] text-ink-3">{dmy(s.date)}{ctx.firms.length > 1 ? ` · ${firmName(ctx.root.settings, s.firm)}` : ""}</div>
                <div className="font-medium">{s.title}</div>
                {s.detail && <div className="text-[0.86rem] text-ink-2">{s.detail}</div>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </Drawer>
  );
}

// ─── Slabs, lot by lot ───

function SlabInventory({ ctx }: { ctx: Ctx }) {
  const { db, update } = ctx;
  const C = ctx.costs;
  const R = ctx.root;
  const [view, setView] = useState<"lots" | "slabs" | "reserved" | "count">(ctx.sub === "slabs:reserved" ? "reserved" : ctx.sub === "slabs:count" ? "count" : "lots");
  const [adjust, setAdjust] = useState<SlabLot | null>(null);
  const liveCount = countsOf(db).find((c) => !c.closedOn);
  useEffect(() => { if (ctx.sub === "slabs:reserved") setUrlTab("slabs"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [reserve, setReserve] = useState<{ lot: SlabLot; r?: Reservation } | null>(null);
  const canReserve = ctx.edit("sales") || ctx.edit("stock");
  const [site, setSite] = useState<"all" | "depot" | "unit">("all");
  const [open, setOpen] = useState<SlabLot | null>(() => (ctx.sub.startsWith("slabs:open:") ? db.lots.find((l) => l.id === ctx.sub.slice(11)) ?? null : null));
  useEffect(() => { if (ctx.sub.startsWith("slabs:open:")) setUrlTab("slabs"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const canAdd = canAddSlabs(ctx);
  // `n` gives "Save and add another" a fresh form each time.
  const [add, setAdd] = useState<{ n: number; keep?: DirectLot } | null>(canAdd && ctx.sub === "slabs:add" ? { n: 0 } : null);
  useEffect(() => { if (ctx.sub === "slabs:add") setUrlTab("slabs"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const canImport = canImportStock(ctx, "slabs");
  const [importing, setImporting] = useState(canImport && ctx.sub === "slabs:import");
  useEffect(() => { if (ctx.sub === "slabs:import") setUrlTab("slabs"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [edit, setEdit] = useState<SlabLot | null>(null);
  const [send, setSend] = useState<SlabLot | null>(null);
  const [move, setMove] = useState<SlabLot | null>(null);
  const [share, setShare] = useState(false);
  const phone = usePhone();
  const seen = useRef<SlabLot[]>([]);
  const unit = (l: SlabLot) => lotUnit(R, l);

  const all = db.lots.filter((l) => l.available > 0);
  const lots = all.filter((l) => (site === "all" || l.site === site) && freeSqft(l) > 0);
  const resRows = reservations(db);
  const resSqft = all.reduce((a, l) => a + reservedSqft(l), 0);
  const stockSqft = all.reduce((a, l) => a + l.available, 0);
  const stockVal = all.reduce((a, l) => a + l.available * unit(l), 0);
  const listVal = all.reduce((a, l) => a + l.available * (l.listRate || 0), 0);
  const slow = all.filter((l) => daysSince(l.createdAt) > 90);
  const inCat = all.filter((l) => l.catalogue).length;
  const blockNo = (l: SlabLot) => R.blocks.find((b) => b.id === l.blockId)?.no;
  const cameIn = (l: SlabLot) => blockIn(R.blocks.find((b) => b.id === l.blockId));
  const src = (l: SlabLot) => blockNo(l) ?? (l.shipmentId ? "Import" : l.source === "purchase" ? "Bought" : "—");

  const cols: Col<SlabLot>[] = [
    { key: "lot", label: "Lot", render: (l) => <div className="flex items-center gap-2.5">{l.photos?.[0] ? <img src={fileSrc(l.photos[0])} alt="" className="h-9 w-12 shrink-0 rounded-md object-cover" /> : null}<span className="whitespace-nowrap font-medium">{l.lotNo}</span></div>, sort: (l) => l.lotNo },
    { key: "blk", label: "Block no.", render: (l) => <span className={`whitespace-nowrap ${blockNo(l) ? "font-medium" : "text-ink-3"}`}>{src(l)}</span>, sort: (l) => src(l) },
    ...(all.some(cameIn) ? [{ key: "bin", label: "Block received", render: (l: SlabLot) => { const x = cameIn(l); return x ? <div><div className="num whitespace-nowrap">{dmy(x.date)}</div>{x.how !== "received" && <div className="text-[0.8rem] text-ink-3">{x.how}</div>}</div> : <span className="text-ink-3">—</span>; }, sort: (l: SlabLot) => cameIn(l)?.date ?? "" }] : []),
    { key: "cd", label: "Date", render: (l) => <div><div className="num whitespace-nowrap">{dmy(l.createdAt)}</div><div className="text-[0.8rem] text-ink-3">{l.blockId ? "cut" : isDirect(l) ? "added" : "bought"}</div></div>, sort: (l) => l.createdAt },
    { key: "q", label: "Quality", render: (l) => <div><div>{l.variety}</div><div className="text-[0.8rem] text-ink-3">{l.thicknessMm} mm · {l.finish} · grade {l.grade}{l.catalogue ? " · in catalogue" : ""}</div><Aka names={lotAliases(R, l)} /></div>, sort: (l) => l.variety },
    { key: "n", label: "Slabs", align: "right", render: (l) => <div><div className="font-medium">{freeCount(l)}</div>{reservedCount(l) > 0 && <div className="text-[0.8rem] text-warn">+{reservedCount(l)} reserved</div>}</div>, sort: (l) => freeCount(l) },
    { key: "s", label: "In stock", align: "right", render: (l) => { const rv = reservedSqft(l); return <div className="whitespace-nowrap"><div>{n2(freeSqft(l))} sq ft</div><div className={`text-[0.8rem] ${rv ? "text-warn" : "text-ink-3"}`}>{rv ? `${n0(rv)} reserved` : `of ${n2(l.sqft)}`}</div></div>; }, sort: (l) => freeSqft(l) },
    ...(C ? [{ key: "c", label: "Cost ₹/sq ft", align: "right" as const, render: (l: SlabLot) => { if (isDirect(l) && !l.cost) return <span className="text-ink-3">Not set</span>; const st = storesPerSqft(R, l); return <div><div className="font-medium">{rs2(unit(l))}</div>{st > 0 && <div className="text-[0.78rem] text-ink-3">incl. {rs2(st)} stores</div>}</div>; }, sort: (l: SlabLot) => unit(l) }] : []),
    { key: "p", label: "List", align: "right", render: (l) => l.listRate ? <div><div>{rs(l.listRate)}</div>{C && !(isDirect(l) && !l.cost) && <div className={`text-[0.8rem] ${l.listRate < unit(l) ? "text-neg" : "text-ink-3"}`}>{l.listRate < unit(l) ? "below cost" : `${Math.round(((l.listRate - unit(l)) / l.listRate) * 100)}% margin`}</div>}</div> : <span className="text-ink-3">Set</span> },
    { key: "w", label: "Where", render: (l) => <div><Badge tone={l.site === "depot" ? "good" : "plain"}>{l.site === "depot" ? "Depot" : "Unit"}</Badge><div className="mt-0.5 text-[0.8rem] text-ink-3">{l.location}</div></div> },
    { key: "age", label: "Age", align: "right", render: (l) => { const a = daysSince(l.createdAt); return <span className={a > 90 ? "text-warn" : ""}>{a} d</span>; }, sort: (l) => daysSince(l.createdAt) },
    ...(canReserve ? [{ key: "rv", label: "", render: (l: SlabLot) => <div className="flex justify-end" onClick={(e) => e.stopPropagation()}><button className="btn btn-quiet btn-sm" onClick={() => setReserve({ lot: l })}><Bookmark size={13} />Reserve</button></div> }] : []),
  ];

  if (importing) return <StockImport ctx={ctx} kind="slabs" onClose={() => setImporting(false)} />;
  if (add) return <AddSlabs key={add.n} ctx={ctx} keep={add.keep} onAgain={(keep) => setAdd({ n: add.n + 1, keep })} onClose={() => setAdd(null)} />;

  return (
    <div>
      <FlowStrip ctx={ctx} here={ctx.firm ? (firmStage(ctx.firm) === 2 ? "dist" : firmStage(ctx.firm) === 1 ? "cut" : null) : null} />
      <div className="stats grid grid-cols-2 lg:grid-cols-4 lg:gap-3">
        <Stat label="Slab stock" value={`${n0(stockSqft)} sq ft`} sub={`${all.length} lots · ${n0(all.reduce((a, l) => a + slabCount(l), 0))} slabs${resSqft ? ` · ${n0(resSqft)} sq ft reserved` : ""}`} />
        {C ? <Stat label="Stock at cost" value={lakh(stockVal)} sub={listVal ? `${lakh(listVal)} at list price` : "Includes stores cost per sq ft"} /> : <Stat label="Stock at list price" value={lakh(listVal)} sub={`${inCat} lots in the dealer catalogue`} />}
        <Stat label="Older than 90 days" value={`${n0(slow.reduce((a, l) => a + l.available, 0))} sq ft`} sub={slow.length ? `${slow.length} lots` : "None"} tone={slow.length ? "warn" : undefined} />
        <Stat label="In dealer catalogue" value={`${inCat} lots`} sub={`${n0(all.filter((l) => l.site === "depot").reduce((a, l) => a + l.available, 0))} sq ft at depot`} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 lg:mt-8 lg:gap-3">
        <Seg tour="tabs" value={view} onChange={setView} tabs={[{ key: "lots", label: "By lot" }, { key: "slabs", label: "By slab" }, { key: "reserved", label: "Reserved", count: resRows.length }, { key: "count", label: liveCount ? `Stock count · ${liveCount.no} open` : "Stock count" }]} />
        {view === "lots" && ctx.mods.processing && <Filter label="Where" value={site} onChange={setSite} options={[{ key: "all", label: "Unit and depot" }, { key: "depot", label: "Depot" }, { key: "unit", label: "Unit" }]} />}
        <div className="ml-auto flex flex-wrap gap-2">{canImport && view !== "count" && view !== "reserved" && <button data-tour="import" className="btn btn-quiet btn-sm max-lg:hidden" onClick={() => setImporting(true)}><Upload size={15} />Import from Excel</button>}{view === "lots" && !phone && lots.length > 0 && <ExportMenu label="Export Excel / PDF" items={[
          { label: "Excel: lots and every slab", run: () => { const ids = new Set(seen.current.map((l) => l.id)); return downloadXlsx(`sankhyaos-slabs-${today()}`, [lotsSheet(R, seen.current, C), slabsSheet(R, allSlabs(db).filter((s) => s.status === "stock" && ids.has(s.lot.id)), heldFor(db))]); } },
          { label: "PDF", run: () => downloadPdf(`sankhyaos-slabs-${today()}`, lotsSheet(R, seen.current, C), { company: ctx.firm?.name || R.settings.company, title: "Slab stock by lot", sub: `${site === "all" ? "" : `${site === "depot" ? "Depot" : "Unit"} · `}${seen.current.length} lots` }) },
        ]} />}{view !== "count" && (ctx.edit("stock") || ctx.edit("processing")) && <button data-tour="count" className="btn btn-quiet btn-sm max-lg:hidden" onClick={() => setView("count")}><ClipboardCheck size={15} />{liveCount ? "Continue count" : "Count stock"}</button>}<button data-tour="share" className="btn btn-quiet btn-sm" onClick={() => setShare(true)}><Images size={15} />Dealer catalogue</button>{canAdd && view !== "count" && <button data-tour="add" className="btn btn-primary btn-sm max-lg:hidden" onClick={() => setAdd({ n: 0 })}><Plus size={15} />Create new slab<Key k="Alt+L" /></button>}</div>
      </div>
      <div className="mt-4">
        {view === "count" ? <CountList ctx={ctx} /> : view === "reserved" ? <ReservedList ctx={ctx} onEdit={(lot, r) => setReserve({ lot, r })} /> : view === "slabs" ? <SlabsView ctx={ctx} /> : (
          <>
            <Table card={{ title: "lot", side: "s", facts: ["q", "n", "p"] }} rows={lots} cols={cols} onRow={setOpen} seen={seen} edit={ctx.edit("stock") ? setEdit : undefined} search={(l) => `${l.lotNo} ${src(l)} ${lotNames(R, l)} ${l.location} ${l.finish}`} del={ctx.admin ? { name: (l) => `lot ${l.lotNo}`, why: (l) => lotWhy(ctx.root, ctx.root.lots.find((x) => x.id === l.id) ?? l), onYes: (l) => { ctx.update((d) => { deleteLot(d, l.id); }); ctx.say(`Lot ${l.lotNo} deleted`, "good"); } } : undefined} empty="No slabs in stock." initialSort={{ key: "age", dir: -1 }} />
            <p className="mt-2 text-[0.8rem] text-ink-3 max-lg:hidden">Click a lot to see its history: opening, every sale, its cost so far and the margin on what is sold. Slabs and sq ft show what is free to sell; reserved slabs are under Reserved.{C ? " Stores issued each month are spread over the sq ft cut that month." : ""}</p>
          </>
        )}
      </div>

      {open && <LotHistory ctx={ctx} lot={db.lots.find((x) => x.id === open.id) ?? open} onClose={() => setOpen(null)}
        onEdit={ctx.edit("stock") || ctx.edit("processing") ? (l) => { setOpen(null); setEdit(l); } : undefined}
        onSend={ctx.firms.length > 1 && (ctx.edit("stock") || ctx.edit("processing")) && lotTargets(db.lots.find((x) => x.id === open.id) ?? open, R.settings).length ? (l) => { setOpen(null); setSend(l); } : undefined}
        onMove={ctx.firms.length < 2 && ctx.edit("processing") && open.site === "unit" && hasDistribution(R) ? (l) => { setOpen(null); setMove(l); } : undefined}
        onAdjust={ctx.edit("stock") || ctx.edit("processing") ? (l) => { setOpen(null); setAdjust(l); } : undefined} />}
      {adjust && <AdjustForm ctx={ctx} lot={db.lots.find((x) => x.id === adjust.id) ?? adjust} onClose={() => setAdjust(null)} />}
      {edit && <LotForm ctx={ctx} lot={edit} onClose={() => setEdit(null)} onSave={(l, sqft) => { update((d) => { const i = d.lots.findIndex((x) => x.id === l.id); d.lots[i] = l; if (sqft) setLotSqft(d, l.id, sqft); }); setEdit(null); }} />}
      {send && <TransferForm ctx={ctx} item={send} kind="lot" onClose={() => setSend(null)} />}
      {move && <MoveForm lot={move} onClose={() => setMove(null)} onSave={(freight, loc) => { update((d) => { const l = d.lots.find((x) => x.id === move.id)!; l.site = "depot"; l.location = loc; l.cost += freight; }); setMove(null); }} />}
      {share && <Catalogue ctx={ctx} onClose={() => setShare(false)} />}
      {reserve && <ReserveForm ctx={ctx} lot={db.lots.find((x) => x.id === reserve.lot.id) ?? reserve.lot} initial={reserve.r} onClose={() => setReserve(null)} />}
    </div>
  );
}

/** A lot from opening to today: where it came from, each sale on its own line, cost so far and margin on what is sold. */
function LotHistory({ ctx, lot: l, onClose, onEdit, onSend, onMove, onAdjust }: { ctx: Ctx; lot: SlabLot; onClose: () => void; onEdit?: (l: SlabLot) => void; onSend?: (l: SlabLot) => void; onMove?: (l: SlabLot) => void; onAdjust?: (l: SlabLot) => void }) {
  const R = ctx.root;
  const C = ctx.costs;
  const party = (id: string) => R.parties.find((p) => p.id === id);
  const block = R.blocks.find((b) => b.id === l.blockId);
  const job = R.jobs.find((j) => j.blockId === l.blockId);
  const stores = storesShare(R, l);
  const all = lotCost(R, l);
  const unit = lotUnit(R, l);
  const noCost = isDirect(l) && !l.cost;
  const opening = l.slabs?.length ? l.slabs.filter((x) => x.status !== "broken").length : l.pieces;
  const broken = l.slabs?.filter((x) => x.status === "broken").length ?? 0;
  const sales = useMemo(() => R.sales.filter((s) => s.lines.some((x) => x.lotId === l.id)).sort((a, b) => a.date.localeCompare(b.date)).map((s) => {
    const ln = s.lines.find((x) => x.lotId === l.id)!;
    const amount = lineEarned(ln); // at the actual rate when one is typed
    const cost = unit * ln.sqft;
    return { s, ln, amount, cost, margin: amount - cost };
  }), [R.sales, l.id, unit]);
  const soldSqft = sales.reduce((a, x) => a + x.ln.sqft, 0);
  const revenue = sales.reduce((a, x) => a + x.amount, 0);
  const soldCost = sales.reduce((a, x) => a + x.cost, 0);
  const margin = revenue - soldCost;
  const came = blockIn(block);
  const sentOn = block?.jw?.sentOn || job?.startedOn || block?.processOn;
  const origin = block ? `Cut from block ${block.no}${job ? ` on ${job.machine}` : ""}` : l.shipmentId ? "Imported as slabs" : l.source === "purchase" ? `Bought from ${party(l.supplierId ?? "")?.company ?? "supplier"}${l.invoiceNo ? `, bill ${l.invoiceNo}` : ""}` : "Added directly to stock";
  const row = "grid grid-cols-[72px_minmax(0,1fr)_auto] gap-3 px-4 py-2.5";
  const brk = C ? lotLines(R, l) : null;

  return (
    <Drawer open wide title={`Lot ${l.lotNo}`} sub={`${l.variety} · ${l.thicknessMm} mm ${l.finish} · grade ${l.grade} · ${l.site === "depot" ? "depot" : "unit"} ${l.location}`} onClose={onClose}
      footer={<>{onEdit && <button className="btn btn-primary" onClick={() => onEdit(l)}><Pencil size={14} />Sq ft, price, rack, alias and photos</button>}{onAdjust && <button className="btn btn-quiet" onClick={() => onAdjust(l)}><SlidersHorizontal size={14} />Adjust stock</button>}<button className="btn btn-quiet" onClick={onClose}>Close</button>
        {ctx.admin && <DelButton label="Delete lot" className={onSend ? "" : "ml-auto"} why={lotWhy(ctx.root, l)} onYes={() => { ctx.update((d) => { deleteLot(d, l.id); }); ctx.say(`Lot ${l.lotNo} deleted`, "good"); onClose(); }} />}
        {onSend && <button className="btn btn-primary btn-sm ml-auto" onClick={() => onSend(l)}><ArrowRight size={14} />Send to distribution</button>}
        {onMove && l.site === "unit" && <button className="btn btn-primary btn-sm ml-auto" onClick={() => onMove(l)}><ArrowRight size={14} />Send to distribution</button>}</>}>
      <div className="mb-4 grid gap-x-6 gap-y-1 rounded-2xl bg-surface px-4 py-3 text-[0.9rem]">
        {lotAliases(R, l).length > 0 && <Fact l="Alias names" v={<span className="notranslate">{lotAliases(R, l).join(", ")}</span>} />}
        {came && <Fact l={came.how === "received" ? "Block received on" : `Block ${came.how} on`} v={dmy(came.date)} />}
        <Fact l="Weight in stock" v={`${nt(lotTonnes(l, l.available, R.settings.density || 2.7))} t${l.kgSqft ? "" : " (worked out from size)"}`} />
      </div>
      {C && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-surface p-4"><div className="text-sm text-ink-2">Total cost of the lot so far</div><div className="num mt-1 text-xl font-semibold">{noCost ? "Not set" : rs(all)}</div><div className="text-[0.8rem] text-ink-3">{noCost ? "Add the cost price to see margins" : <>{rs2(unit)}/sq ft on {n2(l.sqft)} sq ft</>}</div></div>
          <div className="rounded-2xl bg-surface p-4"><div className="text-sm text-ink-2">Sold so far</div><div className="num mt-1 text-xl font-semibold">{rs(revenue)}</div><div className="text-[0.8rem] text-ink-3">{n2(soldSqft)} sq ft · {sales.length} invoice{sales.length === 1 ? "" : "s"}, before GST</div></div>
          <div className={`rounded-2xl p-4 ${margin < 0 ? "bg-neg-soft" : "bg-accent-soft"}`}><div className="text-sm text-ink-2">Net margin on slabs sold</div><div className="num mt-1 text-xl font-semibold">{sales.length && !noCost ? rs(margin) : "—"}</div><div className="text-[0.8rem] text-ink-2">{noCost ? "Cost price not set" : revenue ? `${Math.round((margin / revenue) * 100)}% on sales · cost of sold ${rs(soldCost)}` : "Nothing sold yet"}</div></div>
        </div>
      )}

      {brk && brk.lines.length > 0 && (
        <>
          <div className="mt-5 font-semibold">Cost breakup</div>
          {brk.block && <p className="mt-0.5 text-[0.82rem] text-ink-3">This lot is {n2(l.sqft)} sq ft of the {n2(l.sqft / Math.max(brk.share, 1e-9))} sq ft from block {brk.block.no} ({Math.round(brk.share * 1000) / 10}%), so it carries that share of the block's costs.</p>}
          <div className="mt-2 overflow-hidden rounded-2xl bg-surface text-[0.88rem]">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-4 px-4 py-2 text-[0.76rem] text-ink-3"><span>Cost</span><span className="text-right">₹</span><span className="w-20 text-right">₹/sq ft</span></div>
            {([["block", "Block"], ["process", "Processing"], ["after", "After processing"]] as const).map(([g, name]) => {
              const ls = brk.lines.filter((x) => x.group === g);
              if (!ls.length) return null;
              const sub = ls.reduce((a, x) => a + x.amount, 0);
              return (
                <div key={g} className="border-t border-surface-2">
                  {ls.map((x, i) => (
                    <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-4 px-4 py-1.5">
                      <span>{x.label}</span><span className="num text-right">{rs(x.amount)}</span><span className="num w-20 text-right text-ink-2">{l.sqft ? rs2(x.amount / l.sqft) : "—"}</span>
                    </div>
                  ))}
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-4 px-4 pb-2 pt-1 text-[0.82rem] text-ink-2">
                    <span>{name} total</span><span className="num text-right">{rs(sub)}</span><span className="num w-20 text-right">{l.sqft ? rs2(sub / l.sqft) : "—"}</span>
                  </div>
                </div>
              );
            })}
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-4 border-t border-surface-2 bg-surface-2/50 px-4 py-2.5 font-semibold">
              <span>Total cost of the lot</span><span className="num text-right">{rs(brk.total)}</span><span className="num w-20 text-right">{l.sqft ? rs2(brk.total / l.sqft) : "—"}</span>
            </div>
          </div>
        </>
      )}

      <div className="mt-5 font-semibold">History</div>
      <div className="mt-2 overflow-hidden rounded-2xl bg-surface text-[0.88rem]">
        <div className={`${row} text-[0.76rem] text-ink-3`}><span>Date</span><span>Entry</span><span className="text-right">Sq ft{C ? " · ₹" : ""}</span></div>
        {block && came && (
          <div className={`${row} border-t border-surface-2`}>
            <span className="num">{dmy(came.date)}</span>
            <span><b>{`Block ${block.no} ${came.how}`}</b><span className="block text-[0.8rem] text-ink-3">{[block.source === "own_mine" ? block.mine : party(block.supplierId)?.company, block.tonnes || block.billedTonnes ? `${nt(block.tonnes || block.billedTonnes)} t` : "", block.vehicleNo].filter(Boolean).join(" · ")}</span></span>
            <span />
          </div>
        )}
        {block && sentOn && (
          <div className={`${row} border-t border-surface-2`}>
            <span className="num">{dmy(sentOn)}</span>
            <span>{block.jw ? `Sent to ${party(block.jw.workerId)?.company ?? "job worker"}` : "Issued for processing"}</span>
            <span />
          </div>
        )}
        <div className={`${row} border-t border-surface-2`}>
          <span className="num">{dmy(l.createdAt)}</span>
          <span><b>Opening</b> · {origin}<span className="block text-[0.8rem] text-ink-3">{opening} slabs{broken ? ` · ${broken} broken on the saw` : ""}{C && stores > 0 ? ` · block and sawing ${rs(l.cost)}, stores ${rs(stores)}` : ""}</span></span>
          <span className="num text-right">+{n2(l.sqft)}{C && <span className="block text-[0.8rem] text-ink-3">{rs(all)}</span>}</span>
        </div>
        {(l.trail ?? []).map((t, i) => (
          <div key={`t${i}`} className={`${row} border-t border-surface-2`}>
            <span className="num">{dmy(t.date)}</span>
            <span>Moved to {firmName(R.settings, t.to)}<span className="block text-[0.8rem] text-ink-3">{[t.doc && `challan ${t.doc}`, t.note].filter(Boolean).join(" · ")}</span></span>
            <span className="num text-right text-ink-3">{C && t.value ? rs(t.value) : ""}</span>
          </div>
        ))}
        {sales.map(({ s, ln, amount, cost, margin: m }) => (
          <div key={s.id} className={`${row} border-t border-surface-2`}>
            <span className="num">{dmy(s.date)}</span>
            <span><b>Sale</b> · {s.invoiceNo} · {party(s.customerId)?.company ?? "—"}<span className="block text-[0.8rem] text-ink-3">{ln.slabIds?.length ? `${ln.slabIds.length} slab${ln.slabIds.length > 1 ? "s" : ""} · ` : ""}{rs2(ln.rate)}/sq ft{C ? ` · cost ${rs(cost)} · margin ${rs(m)}` : ""}{s.paid ? "" : " · payment due"}</span></span>
            <span className="num text-right">−{n2(ln.sqft)}{C && <span className={`block text-[0.8rem] ${m < 0 ? "text-neg" : "text-ink-3"}`}>{rs(amount)}</span>}</span>
          </div>
        ))}
        {(l.adjust ?? []).map((a) => (
          <div key={a.id} className={`${row} border-t border-surface-2`}>
            <span className="num">{dmy(a.date)}</span>
            <span><b>Stock {a.slabs > 0 || a.sqft > 0 ? "added" : "removed"}</b>{a.countId ? ` · count ${countsOf(R).find((c) => c.id === a.countId)?.no ?? ""}` : ""}<span className="block text-[0.8rem] text-ink-3">{a.slabs ? `${a.slabs > 0 ? "+" : ""}${a.slabs} slabs · ` : ""}{a.reason} · counted by {a.by}</span></span>
            <span className={`num text-right ${a.sqft < 0 ? "text-neg" : ""}`}>{a.sqft > 0 ? "+" : "−"}{n0(Math.abs(a.sqft))}</span>
          </div>
        ))}
        <div className={`${row} border-t border-surface-2 bg-surface-2/50 font-semibold`}>
          <span />
          <span>In stock now<span className="block text-[0.8rem] font-normal text-ink-3">{slabCount(l)} slabs{reservedCount(l) ? ` · ${reservedCount(l)} reserved` : ""}{C ? ` · ${rs(l.available * unit)} at cost` : ""}</span></span>
          <span className="num text-right">{n2(l.available)}</span>
        </div>
      </div>
      {!sales.length && <div className="mt-3"><Note>No sales from this lot yet.</Note></div>}
    </Drawer>
  );
}
