"use client";
import { SendInvoiceWhatsApp, pdfOf } from "./WhatsApp";
import ExportMenu from "./ExportMenu";
import { PartyForm } from "./Parties";
import { SlabCount } from "./SlabCount";
import { QuoteList } from "./Quotes";
import { quoteParty, saleFromQuote } from "@/lib/stone/quotes";
import { placeAt } from "@/lib/stone/factories";
import { downloadXlsx, save as saveFile } from "@/lib/stone/sheetExport";
import { downloadPdf } from "@/lib/stone/sheetPdf";
import { saleLinesSheet, salesSheet } from "@/lib/stone/stockSheets";
import { Key } from "./Shortcuts";
import { saleWhy } from "@/lib/stone/remove";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRightLeft, Camera, ChevronDown, Download, HandCoins, Pencil, Plus, Printer, Trash2 } from "lucide-react";
import { STATES, saleEarned, cashPart, lineCash, isInternal, lineValue, blockCost, checkGstin, daysSince, dmy, inWords, lakh, n0, n2, rs, rs2, saleCost, saleTaxable, saleTotals, today, uid, purgePlan , moneyShown, nt } from "@/lib/stone/calc";
import { lotUnit, qualities } from "@/lib/stone/costing";
import { godowns, inStock } from "@/lib/stone/godowns";
import { firmOf, firmStage, firmsOf, scope, transfer } from "@/lib/stone/firms";
import { lotSellable } from "@/lib/stone/flow";
import { saleMissing } from "@/lib/stone/required";
import { emptyParty } from "@/lib/stone/seed";
import { PORTS, checks, eInvoice, eWayBill } from "@/lib/stone/gst";
import type { Block, Party, Quote, Sale, SaleLine, SlabLot, StoneDB } from "@/lib/stone/types";
import { canSetSqft, returnSqft, slabCount, syncLot } from "@/lib/stone/slabs";
import { isDirect, lotTonnes } from "@/lib/stone/directlot";
import { isDirectBlock } from "@/lib/stone/directblock";
import { nextInSeries, nextInvoiceNo } from "@/lib/stone/numbering";
import { freeCount, reservations, reservedMap, sellableSqft, sellableTo, tidyReserves } from "@/lib/stone/reserve";
import { cleanAliases, knownAliases, lotAliases } from "@/lib/stone/aliases";
import type { Ctx } from "./StoneApp";
import { AliasField } from "./Aliases";
import { PaymentForm } from "./Ledgers";
import { ledgerOf, owed, saleOpen } from "@/lib/stone/ledger";
import { STATUS_LABEL } from "./BlockForm";
import { fileSrc } from "./files";
import { draftScope, readDraft, useDraftSaver } from "@/lib/stone/drafts";
import { Badge, Drawer, F, Grid, Note, NumIn, Pick, Section, Sel, Seg, Stat, Table, TextIn, Area, readPhoto, setUrlTab, type Col, Filter, DelButton, sizeText, useDimUnit, usePhone } from "./ui";

const qtyUnit = (l: { blockId?: string }) => (l.blockId ? "t" : "sq ft");

export const isExport = (p?: Party) => !!p?.intl;
type Market = "all" | "india" | "export";

/** Sales: invoices in India and abroad, with payment tracking. Slab stock lives under Inventory. */
export default function Depot({ ctx }: { ctx: Ctx }) {
  const { db, update } = ctx;
  const C = ctx.costs;
  const [market, setMarket] = useState<Market>(ctx.sub === "export" || ctx.sub === "india" ? ctx.sub : "all");
  const [pay, setPay] = useState<"all" | "due" | "overdue" | "paid">("all");
  const billFor = ctx.sub.startsWith("bill:") ? ctx.sub.slice(5) : "";
  // Dispatch → "Sell the block" opens a new invoice with that block on it.
  const blockFor = ctx.sub.startsWith("sellblock:") ? ctx.sub.slice(10) : "";
  // Sales has two lists: invoices, and quotations. "quote:<id>" opens one, "fromquote:<id>" starts its invoice.
  const subQuote = ctx.sub.startsWith("fromquote:") ? ctx.sub.slice(10) : "", quoteOpen = ctx.sub.startsWith("quote:") ? ctx.sub.slice(6) : "";
  const [list, setList] = useState<"invoices" | "quotes">(ctx.sub === "quotes" || quoteOpen ? "quotes" : "invoices");
  const [fromQuote, setFromQuote] = useState<Quote | null>(null);
  /** The buyer goes into Masters the first time they are invoiced. */
  const invoiceQuote = (q: Quote) => {
    if (q.saleId && ctx.root.sales.some((x) => x.id === q.saleId)) { ctx.say(`${q.no} is already invoiced`, "neg"); return; }
    if (!quoteParty(ctx.root, q) && ctx.edit("parties")) {
      const p: Party = { ...emptyParty("customer"), id: uid(), company: q.to.company || q.to.name, contact: q.to.name, phone: q.to.phone, whatsapp: q.to.phone, email: q.to.email ?? "", city: q.to.city, state: q.to.state || db.settings.state, gstin: q.to.gstin ?? "", notes: `From quotation ${q.no}`, createdAt: today() };
      update((d) => { d.parties.push(p); const x = (d.quotes ?? []).find((y) => y.id === q.id); if (x) x.customerId = p.id; });
      setFromQuote({ ...q, customerId: p.id });
    } else setFromQuote(q);
    setSale("new");
  };
  useEffect(() => {
    if (ctx.sub === "quotes" || quoteOpen || subQuote) setUrlTab("");
    if (!subQuote) return;
    const q = (ctx.root.quotes ?? []).find((x) => x.id === subQuote);
    if (q && ctx.edit("sales")) invoiceQuote(q); else { setList("quotes"); ctx.say("That quotation is not here. If it was just saved, reload in a few seconds.", "neg"); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [sale, setSale] = useState<Sale | null | "new">((ctx.sub === "new" || billFor || blockFor) && ctx.edit("sales") ? "new" : null);
  useEffect(() => { if (ctx.sub === "new" || billFor || blockFor) setUrlTab(""); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [inv, setInv] = useState<Sale | null>(() => (ctx.sub.startsWith("inv:") ? db.sales.find((x) => x.id === ctx.sub.slice(4)) ?? null : null));
  useEffect(() => { if (ctx.sub.startsWith("inv:")) setUrlTab(""); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [confirmPay, setConfirmPay] = useState<Sale | null>(null);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const phone = usePhone();
  const seen = useRef<Sale[]>([]);
  // Settled invoices are only hidden from the list (never deleted before 72 months), so marking one received needs no warning.
  const clearsNow = false;
  const hiddenIds = useMemo(() => new Set(db.settings.purge?.enabled ? purgePlan(db).sales.map((x) => x.id) : []), [db]);
  const [showHidden, setShowHidden] = useState(false);
  const unitCost = (l: SlabLot) => lotUnit(ctx.root, l);

  const cust = (id: string) => db.parties.find((p) => p.id === id);
  const total = (x: Sale) => saleTotals(x, db.settings.state, cust(x.customerId)?.state ?? db.settings.state).total;
  // What is still unpaid on each invoice comes from the customer's ledger: receipts against it, then the customer's
  // other receipts and advances on the oldest bills first. The same figures as Ledgers and Overview.
  const openMap = useMemo(() => saleOpen(db), [db]);
  const openOf = (x: Sale) => (isInternal(x) ? 0 : x.paid ? 0 : openMap.get(x.id) ?? Math.round(total(x)));
  const unpaid = (x: Sale) => openOf(x) >= 1;
  const rec = useMemo(() => owed(db, "customer"), [db]);
  const outstanding = rec.due;
  const lateSale = (x: Sale) => unpaid(x) && daysSince(x.date) > (cust(x.customerId)?.creditDays ?? 30);
  const late = lateSale;
  const overdue = db.sales.filter(lateSale);
  const exp = (x: Sale) => isExport(cust(x.customerId));
  const recent = db.sales.filter((x) => daysSince(x.date) <= 30 && !isInternal(x));
  const fyStart = `${new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1}-04-01`;
  const fy = db.sales.filter((x) => x.date >= fyStart && !isInternal(x));
  const sum = (xs: Sale[]) => xs.reduce((a, x) => a + saleTaxable(x), 0);
  const salesRows = [...db.sales].reverse().filter((x) => (showHidden || !hiddenIds.has(x.id)) && (market === "all" || (market === "export") === exp(x)) && (pay === "all" || (pay === "paid" ? !unpaid(x) : pay === "overdue" ? late(x) : unpaid(x))));
  const marketSales = db.sales.filter((x) => market === "all" || (market === "export") === exp(x));
  // The state of the firm that billed it decides CGST + SGST or IGST, as on the printed invoice.
  const sellerState = (x: Sale) => (!ctx.firm && ctx.firms.length > 1 ? scope(ctx.root, firmOf(x, ctx.root.settings)).settings.state : db.settings.state);
  const listSheet = () => salesSheet(ctx.root, seen.current, { state: sellerState, open: openOf });
  const listName = `sankhyaos-sales-invoices-${today()}`;
  const saleCols: Col<Sale>[] = [
    { key: "d", label: "Sold on", render: (s) => <span className="num whitespace-nowrap">{dmy(s.date)}</span>, sort: (s) => s.date },
    { key: "no", label: "Invoice", render: (s) => <div><div className="whitespace-nowrap font-medium">{s.invoiceNo}</div>{(s.irn || s.ewayBill) && <div className="text-[0.8rem] text-ink-3">{[s.irn && "IRN", s.ewayBill && "EWB"].filter(Boolean).join(" · ")}</div>}</div>, sort: (s) => s.invoiceNo },
    { key: "c", label: "Customer", render: (s) => { const c = cust(s.customerId); return <div><div>{c?.company ?? "—"}</div><div className="text-[0.8rem] text-ink-3">{[c?.city, c?.intl ? c.country : ""].filter(Boolean).join(", ")}{c?.intl && <span className="ml-1.5 rounded-full bg-surface-2 px-1.5 py-0.5 text-[0.7rem] font-medium text-ink-2">Export</span>}{s.toFirm && <span className="ml-1.5 rounded-full bg-accent-soft px-1.5 py-0.5 text-[0.7rem] font-medium text-accent">{isInternal(s) ? "Own unit · challan" : "Own firm"}</span>}</div></div>; } },
    { key: "lot", label: "Lot sold", render: (s) => <div className="space-y-0.5">{s.lines.map((l) => { const lot = db.lots.find((x) => x.id === l.lotId); const b = db.blocks.find((x) => x.id === l.blockId); return <div key={l.lotId || l.blockId} className="min-w-[7rem]">{b ? <span className="font-medium">Block {b.no}</span> : <><span className="font-medium">{lot?.lotNo ?? "Lot removed"}</span><span className="text-[0.8rem] text-ink-3">{lot ? ` · ${lot.variety}` : ""}{l.slabIds?.length ? ` · ${l.slabIds.length} slab${l.slabIds.length > 1 ? "s" : ""}` : ""}</span></>}</div>; })}</div>, sort: (s) => db.lots.find((x) => x.id === s.lines[0]?.lotId)?.lotNo ?? "" },
    { key: "q", label: "Qty", align: "right", render: (s) => <span className="whitespace-nowrap">{s.lines.some((l) => l.blockId) ? `${n2(s.lines.reduce((a, l) => a + l.sqft, 0))} t` : `${n0(s.lines.reduce((a, l) => a + l.sqft, 0))} sq ft`}</span> },
    { key: "t", label: "Total", align: "right", render: (s) => rs(saleTotals(s, db.settings.state, cust(s.customerId)?.state ?? "08").total), sort: (s) => saleTaxable(s) },
    ...(C ? [{ key: "m", label: "Margin", align: "right" as const, render: (s: Sale) => { const tx = saleEarned(s); const m = tx - saleCost(s, ctx.root.lots, ctx.root.blocks, unitCost); return <span className={m < 0 ? "text-neg" : ""}>{tx ? `${Math.round((m / tx) * 100)}%` : "—"}</span>; } }] : []),
    { key: "p", label: "Payment", render: (s) => { const open = openOf(s); const settled = !s.paid && open < 1; const isLate = lateSale(s); const tone = s.paid || settled ? "bg-accent-soft text-accent" : isLate ? "bg-neg-soft text-neg" : "bg-warn-soft text-warn"; const part = open >= 1 && open < Math.round(total(s)) - 0.5; const label = s.paid ? "Received" : settled ? "Received (advance)" : part ? `Part paid · ${rs(open)} due` : isLate ? `Overdue ${daysSince(s.date)} d` : "Due";
      const late = isLate;
      if (!ctx.edit("sales") || settled) return <Badge tone={s.paid || settled ? "good" : late ? "neg" : "warn"}>{label}</Badge>;
      return (
        <div className="relative inline-flex" onClick={(e) => e.stopPropagation()}>
          <select aria-label={`Payment for ${s.invoiceNo}`} value={s.paid ? "paid" : "due"} onChange={(e) => { const paid = e.target.value === "paid"; if (paid && clearsNow) { setConfirmPay(s); return; } update((d) => { const x = d.sales.find((y) => y.id === s.id)!; x.paid = paid; x.paidOn = paid ? today() : ""; }); ctx.say(paid ? `${s.invoiceNo} marked received` : `${s.invoiceNo} marked due`, "good"); }}
            className={`cursor-pointer appearance-none rounded-full py-1 pl-3 pr-7 text-[0.8rem] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${tone}`}>
            <option value="due">{s.paid ? "Due" : label}</option>
            <option value="paid">Received{s.paidOn ? ` ${dmy(s.paidOn)}` : ""}</option>
          </select>
          <ChevronDown size={13} className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 ${s.paid ? "text-accent" : late ? "text-neg" : "text-warn"}`} />
        </div>
      ); } },
    { key: "a", label: "", render: (s) => <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>{unpaid(s) && ctx.edit("sales") && cust(s.customerId) && <button className="btn btn-quiet btn-sm lg:!px-2" title="Receipt: record a full or part payment" aria-label="Receipt" onClick={() => setReceipt(s)}><HandCoins size={15} /><span className="lg:hidden">Receipt</span></button>}<button className="btn btn-quiet btn-sm lg:!px-2" title="View or print the invoice" aria-label="Invoice" onClick={() => setInv(s)}><Printer size={15} /><span className="lg:hidden">Invoice</span></button></div> },
  ];

  if (sale) return <SaleForm ctx={ctx} initial={sale === "new" ? null : sale} billFor={sale === "new" && !fromQuote ? billFor : ""} blockFor={sale === "new" && !fromQuote ? blockFor : ""} quote={sale === "new" ? fromQuote : null} onClose={() => { setSale(null); setFromQuote(null); }} onSaved={(s) => {
    // The enquiry behind the quotation is won.
    if (fromQuote?.leadId && ctx.mode === "cloud") void fetch("/api/stone/market", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lead", id: fromQuote.leadId, status: "won" }) }).catch(() => {});
    setSale(null); setFromQuote(null); setList("invoices"); setInv(s);
  }} />;
  const tabs = <Seg tour="tabs" value={list} onChange={setList} tabs={[{ key: "invoices", label: "Invoices" }, { key: "quotes", label: "Quotations", count: (db.quotes ?? []).length || undefined }]} />;
  if (list === "quotes") return <div>{tabs}<QuoteList ctx={ctx} openId={quoteOpen} onInvoice={invoiceQuote} /></div>;
  return (
    <div>
      <div className="mb-4 lg:mb-5">{tabs}</div>
      <div className="stats grid grid-cols-2 lg:grid-cols-4 lg:gap-3">
        <Stat label="India sales, last 30 days" value={lakh(sum(recent.filter((x) => !exp(x))))} sub={`${recent.filter((x) => !exp(x)).length} invoices · ${lakh(sum(fy.filter((x) => !exp(x))))} this year`} />
        <Stat label="Export sales, last 30 days" value={lakh(sum(recent.filter(exp)))} sub={`${recent.filter(exp).length} invoices · ${lakh(sum(fy.filter(exp)))} this year`} />
        <Stat label="To collect" value={lakh(outstanding)} sub={`${rec.parties} customer${rec.parties === 1 ? "" : "s"}${rec.advances >= 1 ? ` · ${lakh(rec.advances)} advances held` : ""}`} />
        <Stat label="Past credit days" value={`${overdue.length}`} sub={overdue.length ? lakh(overdue.reduce((a, x) => a + openOf(x), 0)) : "Nothing overdue"} tone={overdue.length ? "neg" : undefined} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 lg:mt-8 lg:gap-3">
        {(ctx.mods.exports || db.parties.some((p) => p.intl) || market !== "all") && <Filter label="Market" value={market} onChange={setMarket} options={[{ key: "india", label: "India", count: db.sales.filter((x) => !exp(x)).length }, { key: "export", label: "Export", count: db.sales.filter(exp).length }, { key: "all", label: "Total", count: db.sales.length }]} />}
        <Filter tour="payment" label="Payment" value={pay} onChange={setPay} options={[{ key: "all", label: "Any" }, { key: "due", label: "Due", count: marketSales.filter(unpaid).length }, { key: "overdue", label: "Overdue", count: marketSales.filter(late).length }, { key: "paid", label: "Received" }]} />
        <div className="ml-auto flex flex-wrap gap-2">
          {!phone && salesRows.length > 0 && <ExportMenu label="Export Excel / PDF" items={[
            { label: "Excel: invoices and items sold", run: () => downloadXlsx(listName, [listSheet(), saleLinesSheet(ctx.root, seen.current)]) },
            { label: "PDF", run: () => downloadPdf(listName, listSheet(), { company: ctx.firm?.name || ctx.root.settings.company, title: "Sales invoices", sub: `${[market === "india" ? "India" : market === "export" ? "Export" : "", pay === "all" ? "" : pay === "paid" ? "Received" : pay === "overdue" ? "Overdue" : "Due"].filter(Boolean).map((x) => `${x} · `).join("")}${seen.current.length} invoices` }) },
          ]} />}
          {ctx.edit("sales") && <button data-tour="add" className="btn btn-primary btn-sm max-lg:hidden" onClick={() => setSale("new")}><Plus size={15} />{market === "export" ? "New export sale" : "New sale"}<Key k="Alt+N" /></button>}
        </div>
      </div>
      <div className="mt-4">
        {hiddenIds.size > 0 && <div className="mb-3 flex flex-wrap items-center gap-2 text-[0.86rem] text-ink-2">{showHidden ? "Showing settled invoices too." : `${hiddenIds.size} settled invoice${hiddenIds.size > 1 ? "s are" : " is"} hidden (kept for 72 months).`}<button className="font-medium text-accent underline-offset-4 hover:underline" onClick={() => setShowHidden((v) => !v)}>{showHidden ? "Hide them" : "Show them"}</button></div>}
        {market !== "all" && salesRows.length > 0 && <div className="mb-3 text-sm text-ink-2">{salesRows.length} invoices · {lakh(sum(salesRows))} before GST · {lakh(salesRows.reduce((a, x) => a + total(x), 0))} billed</div>}
        <Table card={{ title: "c", side: "t", facts: ["no", "d"], foot: ["p", "a"] }} rows={salesRows} cols={saleCols} onRow={(s) => (ctx.edit("sales") ? setSale(s) : setInv(s))} seen={seen} edit={ctx.edit("sales") ? setSale : undefined} search={(s) => `${s.invoiceNo} ${cust(s.customerId)?.company} ${cust(s.customerId)?.country ?? ""} ${s.vehicleNo} ${s.lines.map((l) => db.lots.find((x) => x.id === l.lotId)?.lotNo ?? "").join(" ")}`} del={ctx.admin ? { name: (s) => `invoice ${s.invoiceNo}`, why: (s) => saleWhy(ctx.root, s), onYes: (s) => { update((d) => { deleteSale(d, s); }); ctx.say(`Invoice ${s.invoiceNo} deleted; its stock is back`, "good"); } } : undefined} empty={market === "export" ? "No export sales yet. Add an international customer under Masters → Customers, then make a sale to them." : market === "india" ? "No sales in India yet." : "No sales yet."} />
      </div>

      {receipt && cust(receipt.customerId) && <PaymentForm ctx={ctx} party={cust(receipt.customerId)!} kind="customer" doc={{ kind: "sale", id: receipt.id }} amount={Math.max(0, Math.round(openOf(receipt)))} onClose={() => setReceipt(null)} />}
      {inv && <Invoice ctx={ctx} sale={db.sales.find((x) => x.id === inv.id) ?? inv} state={sellerState(inv)} open={openOf} onEdit={ctx.edit("sales") ? (s) => { setInv(null); setSale(s); } : undefined} onClose={() => setInv(null)} />}
      {confirmPay && (
        <Drawer open title={`Payment received for ${confirmPay.invoiceNo}?`} sub={`${cust(confirmPay.customerId)?.company ?? ""} · ${rs(total(confirmPay))}`} onClose={() => setConfirmPay(null)}
          footer={<><button className="btn btn-primary" onClick={() => { const id = confirmPay.id; update((d) => { const x = d.sales.find((y) => y.id === id); if (x) { x.paid = true; x.paidOn = today(); } }); ctx.say(`${confirmPay.invoiceNo} received and cleared`, "good"); setConfirmPay(null); }}>Mark received and delete</button><button className="btn btn-quiet" onClick={() => setConfirmPay(null)}>Cancel</button></>}>
          <Note tone="warn">Auto-clean is on, so this invoice is deleted from Sankhya OS as soon as it is marked received. Your accounts software and GST returns keep their own copy.</Note>
          <button className="btn btn-quiet btn-sm mt-4" onClick={() => { setInv(confirmPay); setConfirmPay(null); }}><Printer size={14} />Open the invoice to save a PDF first</button>
        </Drawer>
      )}
    </div>
  );
}

/** Price, rack, alias names and dealer photos of a lot. */
export function LotForm({ ctx, lot, onSave, onClose, onSend }: { ctx: Ctx; lot: SlabLot; onSave: (l: SlabLot, sqft?: number) => void; onClose: () => void; onSend?: () => void }) {
  const [l, setL] = useState<SlabLot>({ ...lot, photos: lot.photos ?? [] });
  const can = ctx.edit("stock");
  // Slabs added without a block or bill have only the cost someone types: it can be filled in or corrected here.
  const was = lot.sqft > 0 ? Math.round((lot.cost / lot.sqft) * 100) / 100 : 0;
  const [costRate, setCostRate] = useState(was);
  const [sqft, setSqft] = useState(lot.sqft);
  const measured = can && canSetSqft(lot);
  const newSqft = measured && sqft > 0 && sqft !== lot.sqft ? sqft : undefined;
  const add = async (files: FileList | null) => {
    if (!files) return;
    const urls = await Promise.all([...files].slice(0, 8).map((f) => readPhoto(f, 1400)));
    setL((x) => ({ ...x, photos: [...(x.photos ?? []), ...urls].slice(0, 8) }));
  };
  return (
    <Drawer open title={`Lot ${lot.lotNo}`} sub={`${lot.variety} · ${lot.thicknessMm} mm ${lot.finish}${ctx.costs && !(isDirect(lot) && !lot.cost) ? ` · cost ${rs2(lotUnit(ctx.root, lot))}/sq ft` : ""}`} onClose={onClose}
      footer={can ? <><button className="btn btn-primary" onClick={() => onSave({ ...l, aliases: cleanAliases(l.aliases, l.variety), ...(costRate !== was ? { cost: Math.round(costRate * (newSqft ?? l.sqft)) } : {}) }, newSqft)}>Save</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{onSend && <button className="btn btn-quiet btn-sm ml-auto" onClick={onSend}><ArrowRightLeft size={14} />Send to firm</button>}</> : <button className="btn btn-quiet" onClick={onClose}>Close</button>}>
      <Grid>
        <F label="List price"><NumIn value={l.listRate} onChange={(v) => setL({ ...l, listRate: v })} suffix="₹/sq ft" /></F>
        {ctx.costs && isDirect(l) && <F label="Cost price" hint="What it cost you, with freight. Margins need it."><NumIn value={costRate} onChange={setCostRate} suffix="₹/sq ft" /></F>}
        <F label="Rack / A-frame"><TextIn value={l.location} onChange={(v) => setL({ ...l, location: v })} /></F>
        {measured ? <F label="Total sq ft" hint={`${slabCount(lot)} slabs. Type the measured total; it is shared over them.`}><NumIn value={sqft} onChange={setSqft} suffix="sq ft" /></F>
          : l.slabs?.length ? <F label="Sq ft in stock" hint="Change single slabs under By slab"><div className="field num">{n0(l.available)} sq ft · {l.slabs.filter((x) => x.status === "stock").length} slabs</div></F>
          : <F label="Sq ft in stock" hint="Correct after a physical count"><NumIn value={l.available} onChange={(v) => setL({ ...l, available: v })} suffix="sq ft" /></F>}
        <F label="Grade"><Sel value={l.grade} onChange={(v) => setL({ ...l, grade: v as SlabLot["grade"] })} options={["A", "B", "C", "Commercial"].map((v) => ({ v, l: v }))} /></F>
        <div className="sm:col-span-2"><AliasField value={l.aliases} onChange={(v) => setL((x) => ({ ...x, aliases: v }))} actual={l.variety} known={knownAliases(ctx.root, l.variety)} from={cleanAliases(ctx.root.blocks.find((b) => b.id === l.blockId)?.aliases, l.variety)} /></div>
      </Grid>
      <Section title="Photos for dealers">
        <div className="flex flex-wrap gap-2">
          {(l.photos ?? []).map((p, i) => (
            <div key={i} className="relative h-24 w-32 overflow-hidden rounded-xl bg-surface-2">
              <img src={fileSrc(p)} alt={`Lot ${l.lotNo} photo ${i + 1}`} className="h-full w-full object-cover" />
              {can && <button className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white" aria-label="Remove photo" onClick={() => setL((x) => ({ ...x, photos: (x.photos ?? []).filter((_, j) => j !== i) }))}><Trash2 size={12} /></button>}
            </div>
          ))}
          {can && (l.photos ?? []).length < 8 && (
            <label className="grid h-24 w-32 cursor-pointer place-items-center rounded-xl bg-surface-2 text-ink-2 transition-colors hover:bg-surface-3">
              <span className="flex flex-col items-center gap-1 text-xs"><Camera size={18} />Add photos</span>
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => add(e.target.files)} />
            </label>
          )}
        </div>
        <p className="mt-2 text-[0.82rem] text-ink-3">Shoot the full slab in daylight, plus one close-up of the pattern. Wet the surface for unpolished stone.</p>
        <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl bg-surface px-4 py-3">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={!!l.catalogue} disabled={!can} onChange={(e) => setL({ ...l, catalogue: e.target.checked })} />
          <span><span className="block font-medium">Show in the dealer catalogue</span><span className="block text-[0.8rem] text-ink-3">Dealers see photos, size, sq ft available{ctx.db.settings.catalogue?.showRates ? " and list price" : ""}. Never cost.</span></span>
        </label>
        <div className="mt-3"><F label="Note for dealers"><TextIn value={l.note ?? ""} onChange={(v) => setL({ ...l, note: v })} placeholder="Book-matched pairs available" /></F></div>
      </Section>
    </Drawer>
  );
}

export function BuyForm({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const { db, update } = ctx;
  const suppliers = db.parties.filter((p) => p.kind === "supplier");
  // Keeps a draft as you type (lib/stone/drafts.ts), so leaving this screen loses nothing.
  const dKey = `${draftScope(ctx.mode, ctx.me)}:slabbuy`;
  const blankBuy = { supplierId: "", invoiceNo: "", date: today(), variety: "", aliases: undefined as string[] | undefined, stoneType: "marble" as SlabLot["stoneType"], thicknessMm: 18, finish: "Polished", grade: "A" as SlabLot["grade"], pieces: 0, sqft: 0, rate: 0, freight: 0, freightIncl: false, gstRate: 18, listRate: 0, location: "" };
  const [f, setF] = useState(() => ({ ...blankBuy, ...(readDraft<typeof blankBuy>(dKey) ?? {}) }));
  const value = f.sqft * f.rate;
  const discardDraft = useDraftSaver(dKey, { label: "Slabs bought", detail: suppliers.find((p) => p.id === f.supplierId)?.company, view: "purchases", sub: "slabs:new" }, f);
  const C = ctx.costs;
  const err = !f.supplierId ? "Choose the supplier" : !f.invoiceNo.trim() ? "Enter the bill no." : !f.date ? "Enter the bill date" : !f.variety ? "Enter the quality" : !(f.thicknessMm > 0) ? "Enter the thickness" : !(f.pieces > 0) ? "Enter the number of slabs" : !f.sqft ? "Enter sq ft" : C && !(f.rate > 0) ? "Enter the rate on the bill" : "";
  const save = () => {
    update((d) => {
      const n = d.lots.reduce((m, l) => Math.max(m, parseInt(l.lotNo.replace(/\D/g, "")) || 0), 100) + 1;
      d.lots.push({
        id: uid(), lotNo: `L-${n}`, blockId: "", shipmentId: "", variety: f.variety, aliases: cleanAliases(f.aliases, f.variety), stoneType: f.stoneType, thicknessMm: f.thicknessMm, finish: f.finish, grade: f.grade,
        pieces: f.pieces, sqft: f.sqft, available: f.sqft, cost: Math.round(value + f.freight), listRate: f.listRate, site: "depot", location: f.location, createdAt: f.date,
        source: "purchase", supplierId: f.supplierId, invoiceNo: f.invoiceNo, gstRate: f.gstRate, buyValue: value, photos: [],
      });
    });
    discardDraft();
    ctx.say("Slab lot added to stock", "good");
    onClose();
  };
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF({ ...f, [k]: v });
  return (
    <Drawer open wide page title="Slabs bought" sub="Slabs bought from another unit or importer go straight into stock with their cost." onClose={onClose}
      footer={<><button className="btn btn-primary" disabled={Boolean(err)} onClick={save}>Add to stock</button><button className="btn btn-quiet" onClick={() => { discardDraft(); onClose(); }}>Cancel</button>{err && <span className="text-sm text-ink-3">{err}</span>}</>}>
      <Section title="Supplier bill">
        <Grid cols={3}>
          <F label="Supplier *" span={2}><Sel value={f.supplierId} onChange={(v) => set("supplierId", v)} placeholder="Choose supplier" options={suppliers.map((p) => ({ v: p.id, l: `${p.company}${p.city ? ` · ${p.city}` : ""}` }))} /></F>
          <F label="Bill no. *"><TextIn value={f.invoiceNo} onChange={(v) => set("invoiceNo", v)} upper /></F>
          <F label="Bill date *"><TextIn type="date" value={f.date} onChange={(v) => set("date", v)} /></F>
          <F label="GST on bill"><NumIn value={f.gstRate} onChange={(v) => set("gstRate", v)} suffix="%" /></F>
        </Grid>
      </Section>
      <Section title="Slabs">
        <Grid cols={3}>
          <F label="Quality (actual name) *" span={2}><TextIn value={f.variety} onChange={(v) => set("variety", v)} list="buy-varieties" placeholder="Rajnagar White" /><datalist id="buy-varieties">{qualities(db).map((v) => <option key={v} value={v} />)}</datalist></F>
          <F label="Stone"><Sel value={f.stoneType} onChange={(v) => set("stoneType", v as SlabLot["stoneType"])} options={["marble", "granite", "sandstone", "quartzite", "onyx", "other"].map((v) => ({ v, l: v[0].toUpperCase() + v.slice(1) }))} /></F>
          <AliasField value={f.aliases} onChange={(v) => setF((x) => ({ ...x, aliases: v }))} actual={f.variety} known={knownAliases(ctx.root, f.variety)} />
          <F label="Thickness *"><NumIn value={f.thicknessMm} onChange={(v) => set("thicknessMm", v)} suffix="mm" /></F>
          <F label="Finish"><Sel value={f.finish} onChange={(v) => set("finish", v)} options={["Polished", "Honed", "Leather", "Flamed", "Rough-cut"].map((v) => ({ v, l: v }))} /></F>
          <F label="Grade"><Sel value={f.grade} onChange={(v) => set("grade", v as SlabLot["grade"])} options={["A", "B", "C", "Commercial"].map((v) => ({ v, l: v }))} /></F>
          <F label="Slabs *"><NumIn value={f.pieces} onChange={(v) => set("pieces", v)} /></F>
          <F label="Sq ft *"><NumIn value={f.sqft} onChange={(v) => set("sqft", v)} suffix="sq ft" /></F>
          <F label="Rate on bill" req={C}><NumIn value={f.rate} onChange={(v) => set("rate", v)} suffix="₹/sq ft" /></F>
          <F label="Freight to depot" hint={<label className="flex items-center gap-1.5"><input type="checkbox" checked={f.freightIncl} onChange={(e) => setF({ ...f, freightIncl: e.target.checked, freight: e.target.checked ? 0 : f.freight })} />No separate freight</label>}><NumIn value={f.freight} onChange={(v) => set("freight", v)} suffix="₹" /></F>
          <F label="Your list price"><NumIn value={f.listRate} onChange={(v) => set("listRate", v)} suffix="₹/sq ft" /></F>
          <F label="Rack / A-frame"><TextIn value={f.location} onChange={(v) => set("location", v)} /></F>
        </Grid>
        <div className="mt-3 rounded-2xl bg-surface p-4 text-[0.9rem]">
          <div className="flex justify-between text-ink-2"><span>Bill value before GST</span><span className="num text-ink">{rs(value)}</span></div>
          <div className="flex justify-between text-ink-2"><span>Landed cost per sq ft (with freight)</span><span className="num text-ink">{f.sqft ? rs2((value + f.freight) / f.sqft) : "—"}</span></div>
          {f.listRate > 0 && f.sqft > 0 && f.listRate < (value + f.freight) / f.sqft && <div className="mt-2"><Note tone="warn">List price is below the landed cost.</Note></div>}
        </div>
      </Section>
    </Drawer>
  );
}

/** Invoice to our own unit in the same firm: a stock move on a delivery challan, not a sale. */
export const SELF = "_self";

/** A block billed to one of our own firms moves there and goes into its godown; it does not leave the group. */
function moveIn(d: StoneDB, b: Block, sale: Sale, value: number) {
  const dest = firmsOf(d.settings).find((f) => f.id === sale.toFirm);
  if (sale.toFirm !== SELF) transfer(b, d.settings, { date: sale.date, to: sale.toFirm!, doc: sale.invoiceNo, value, note: "Billed on sales invoice", vehicleNo: sale.vehicleNo, freight: sale.freightBy === "customer" ? 0 : sale.freight });
  if (sale.toFirm === SELF || !dest?.modules.quarry) { b.status = "godown"; b.godown = b.godown || godowns(d)[0] || ""; b.receivedOn = sale.date; placeAt(b); }
  if (sale.vehicleNo) b.vehicleNo = sale.vehicleNo.toUpperCase();
}
function moveBack(d: StoneDB, b: Block, sale: Sale) {
  if (b.status !== "godown") return; // already issued or cut at the receiving unit: leave it there
  const last = b.trail?.[b.trail.length - 1];
  if (sale.toFirm !== SELF && last && last.doc === sale.invoiceNo) { b.trail = b.trail!.slice(0, -1); b.firmId = last.from; }
  const back = firmsOf(d.settings).find((f) => f.id === firmOf(b, d.settings));
  if (b.source === "own_mine" && (sale.toFirm === SELF || back?.modules.quarry)) { b.status = "at_mine"; b.godown = ""; b.receivedOn = ""; }
}

/** Cancels an invoice: its slabs and blocks go back into stock, then the invoice is removed. */
export function deleteSale(d: StoneDB, sale: Sale) {
  for (const l of sale.lines) release(d, l, sale);
  d.sales = d.sales.filter((x) => x.id !== sale.id);
  // The quotation it came from can be invoiced again.
  for (const q of d.quotes ?? []) if (q.saleId === sale.id) { q.status = q.sentAt ? "sent" : "draft"; delete q.saleId; }
}

function release(d: StoneDB, l: SaleLine, sale?: Sale) {
  if (l.blockId && sale?.toFirm) { const b = d.blocks.find((x) => x.id === l.blockId); if (b) moveBack(d, b, sale); return; }
  if (l.blockId) { const b = d.blocks.find((x) => x.id === l.blockId); if (b && b.status === "sold") b.status = b.source === "own_mine" && !b.godown ? "at_mine" : "godown"; return; }
  const lot = d.lots.find((x) => x.id === l.lotId);
  if (!lot) return;
  if (l.slabIds && lot.slabs?.length) { for (const x of lot.slabs) if (l.slabIds.includes(x.id) && x.status === "sold") { x.status = "stock"; delete x.saleId; } syncLot(lot); }
  else returnSqft(lot, l.sqft);
}

function take(d: StoneDB, l: SaleLine, saleId: string, sale?: Sale) {
  if (l.blockId && sale?.toFirm) { const b = d.blocks.find((x) => x.id === l.blockId); if (b) moveIn(d, b, sale, Math.round(l.sqft * l.rate)); return; }
  if (l.blockId) { const b = d.blocks.find((x) => x.id === l.blockId); if (b) b.status = "sold"; return; }
  const lot = d.lots.find((x) => x.id === l.lotId);
  if (!lot) return;
  if (l.slabIds && lot.slabs?.length) { for (const x of lot.slabs) if (l.slabIds.includes(x.id)) { x.status = "sold"; x.saleId = saleId; } syncLot(lot); tidyReserves(lot); }
  else lot.available -= l.sqft;
}

/** Invoice lines for every slab reserved for this customer in the firm on screen, at the agreed rates. */
function reservedLines(db: StoneDB, customerId: string): SaleLine[] {
  return reservations(db).filter((x) => x.r.customerId === customerId).map((x) => ({ lotId: x.lot.id, slabIds: x.slabs.map((y) => y.id), sqft: x.sqft, rate: x.r.rate }));
}

/** Adds reserved lines to a sale: a lot already on it gets the reserved slabs ticked and the agreed rate. */
function withReserved(lines: SaleLine[], add: SaleLine[], lots: SlabLot[]): SaleLine[] {
  const out = lines.map((l) => ({ ...l }));
  for (const a of add) {
    const ex = out.find((l) => l.lotId === a.lotId && !l.blockId);
    if (!ex) { out.push(a); continue; }
    const ids = [...new Set([...(ex.slabIds ?? []), ...(a.slabIds ?? [])])];
    const lot = lots.find((l) => l.id === a.lotId);
    ex.slabIds = ids;
    ex.rate = a.rate;
    if (!ex.measured) ex.sqft = Math.round((lot?.slabs ?? []).filter((y) => ids.includes(y.id)).reduce((t, y) => t + y.sqft, 0) * 100) / 100;
  }
  return out;
}

function SaleForm({ ctx, initial, billFor = "", blockFor = "", quote = null, onClose, onSaved }: { ctx: Ctx; initial: Sale | null; billFor?: string; blockFor?: string; quote?: Quote | null; onClose: () => void; onSaved: (s: Sale) => void }) {
  const [dimU] = useDimUnit();
  const { db, update } = ctx;
  const C = ctx.costs;
  const customers = db.parties.filter((p) => p.kind === "customer" && !p.ownFirm);
  // Our own firms as buyers: another firm of the group (its own GSTIN), or our own unit in this same firm.
  // In the group view the seller is the firm holding the block, known once a block is picked.
  const pickedFirm = (lines: SaleLine[]) => { const b = ctx.root.blocks.find((x) => x.id === lines.find((l) => l.blockId)?.blockId); return b ? firmOf(b, ctx.root.settings) : ""; };
  /** The firm whose slabs or block are on the bill: in the group view it is the one billing. */
  const holderOf = (l: SaleLine | undefined) => { const x = l && (l.blockId ? ctx.root.blocks.find((b) => b.id === l.blockId) : ctx.root.lots.find((y) => y.id === l.lotId)); return x ? firmOf(x, ctx.root.settings) : ""; };
  const seller = initial?.firmId || ctx.firm?.id || "";
  const sellerFirm = ctx.firms.find((f) => f.id === seller);
  const ownFirms = [
    // Blocks only go forward to a unit that cuts them; slabs reach distribution with Send to distribution on the lot.
    ...ctx.firms.filter((f) => f.id !== seller && f.modules.processing && firmStage(f) === 1).map((f) => ({ v: `firm:${f.id}`, l: `Own firm · ${f.name}` })),
    ...((sellerFirm ? sellerFirm.modules.quarry && sellerFirm.modules.processing : ctx.mods.quarry && ctx.mods.processing && ctx.firms.length < 2) ? [{ v: `firm:${SELF}`, l: "Yourself · own manufacturing unit (same firm)" }] : []),
  ];
  const transporters = db.parties.filter((p) => p.kind === "transporter");
  const nextNo = nextInvoiceNo(db);
  // A draft's invoice no. may have been used by a sale saved since: then it takes the next free one.
  const restoreSale = (d: Sale | null) => (d ? { ...d, id: "", invoiceNo: db.sales.some((x) => x.invoiceNo === d.invoiceNo) ? nextNo : d.invoiceNo } : null);
  // A new sale (not one opened for a customer's reserved slabs or a block) keeps a draft as you type.
  const made = useMemo(() => (quote ? saleFromQuote(ctx.root, quote, free(nextInvoiceNo(quote.firmId && !ctx.firm && ctx.firms.length > 1 ? scope(ctx.root, quote.firmId) : db))) : null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const dKey = !initial && !billFor && !blockFor && !quote ? `${draftScope(ctx.mode, ctx.me)}:sale` : null;
  const [s, setS] = useState<Sale>(() => initial ? structuredClone(initial) : made ? made.sale : restoreSale(readDraft<Sale>(dKey)) ?? { id: "", invoiceNo: nextNo, date: today(), customerId: billFor, lines: billFor ? reservedLines(db, billFor) : [], freight: 0, vehicleNo: "", ewayBill: "", gstRate: 18, hsn: "6802", paid: false, notes: "" });
  const discardDraft = useDraftSaver(dKey, { label: "New sale", detail: db.parties.find((p) => p.id === s.customerId)?.company, view: "sales", sub: "new" }, s);
  // Slabs are sold from distribution: lots still at the unit appear once they are sent on.
  const lotsAvail = db.lots.filter((l) => (lotSellable(l, ctx.root) && sellableSqft(l, s.customerId) > 0) || s.lines.some((x) => x.lotId === l.id));
  const heldAtUnit = db.lots.filter((l) => !lotSellable(l, ctx.root) && l.available > 0).length;
  // Group view, a new bill: numbered in the series of the firm that owns the stone, until a number is typed by hand.
  const group = !initial && !ctx.firm && ctx.firms.length > 1, biller = group ? s.firmId || holderOf(s.lines[0]) : "", billerDb = biller ? scope(ctx.root, biller) : db;
  const numberFor = (id: string) => { const x = id ? scope(ctx.root, id) : db; return id && !(x.settings.invoicePrefix || x.settings.firstInvoiceNo || x.sales.length) ? nextNo : free(nextInvoiceNo(x)); };
  /** Bills made in the group view before each went to its own firm may already have used the number. */
  function free(no: string) { const used = ctx.root.sales.map((x) => x.invoiceNo).filter(Boolean); return used.includes(no) ? nextInSeries(no, used) : no; }
  const offered = useRef(new Set([nextNo]));
  useEffect(() => {
    if (!group || quote) return;
    const no = numberFor(biller), was = offered.current.has(s.invoiceNo);
    offered.current.add(no);
    if (was && s.invoiceNo !== no) setS((o) => ({ ...o, invoiceNo: no }));
  }, [biller]); // eslint-disable-line react-hooks/exhaustive-deps
  const resLines = s.customerId ? reservedLines(db, s.customerId) : [];
  const resMissing = resLines.filter((r) => !r.slabIds!.every((id) => s.lines.some((l) => l.lotId === r.lotId && l.slabIds?.includes(id))));
  const resFor = (lot: SlabLot | undefined, id: string) => (lot ? reservedMap(lot).get(id) : undefined);
  const clash = s.lines.flatMap((l) => { const lot = db.lots.find((x) => x.id === l.lotId); return (l.slabIds ?? []).map((id) => ({ lot, id, r: resFor(lot, id) })); }).find((x) => x.r && x.r.customerId !== s.customerId);
  const blocksAvail = db.blocks.filter((b) => inStock(b) || s.lines.some((x) => x.blockId === b.id));
  const sellBlocks = ctx.mods.quarry || ctx.mods.buyBlocks || ctx.mods.imports || !!s.toFirm || blocksAvail.length > 0;
  const self = s.toFirm === SELF;
  const toFirm = s.toFirm && !self ? ctx.firms.find((f) => f.id === s.toFirm) : undefined;
  const pickCustomer = (v: string, made?: Party) => {
    if (v.startsWith("firm:")) {
      const id = v.slice(5);
      const p = ctx.root.parties.find((x) => x.kind === "customer" && x.ownFirm === id);
      setS({ ...s, toFirm: id, customerId: p?.id ?? "", lines: s.lines.filter((l) => l.blockId), lut: false, gstRate: id === SELF ? 0 : s.gstRate || 5, hsn: s.hsn === "6802" ? "2515" : s.hsn, ...(id === SELF ? { freightBy: "customer" as const } : {}) });
      return;
    }
    const n = made ?? db.parties.find((p) => p.id === v); const was = isExport(c);
    setS({ ...s, toFirm: undefined, customerId: v, ...(n?.intl && !was ? { lut: true, gstRate: 0 } : !n?.intl && was ? { lut: false, gstRate: s.hsn === "6802" ? 18 : 5 } : {}) });
  };
  // A new customer straight from the bill: the full customer form opens over it, and the saved customer goes on the bill.
  const canAddCust = ctx.edit("parties");
  const [newCust, setNewCust] = useState<Party | null>(null);
  const addCustomer = (q = "") => {
    const name = q.trim();
    const dup = name ? customers.find((p) => p.company.trim().toLowerCase() === name.toLowerCase()) : undefined;
    if (dup) return pickCustomer(dup.id);
    setNewCust({ ...emptyParty("customer"), company: name, state: db.settings.state });
  };
  const saveCustomer = (p: Party) => {
    ctx.update((d) => { d.parties.push(p); });
    pickCustomer(p.id, p);
    setNewCust(null);
    ctx.say(`${p.company} added and put on this invoice`, "good");
  };
  const orig = useMemo(() => Object.fromEntries((initial?.lines ?? []).filter((l) => l.lotId).map((l) => [l.lotId, l.sqft])), [initial]);
  const avail = (id: string) => (db.lots.find((l) => l.id === id)?.available ?? 0) + (orig[id] ?? 0);
  const c = db.parties.find((p) => p.id === s.customerId);
  const t = saleTotals(s, billerDb.settings.state, c?.state ?? billerDb.settings.state);
  const cost = saleCost(s, db.lots, db.blocks, (l) => lotUnit(ctx.root, l));
  const sameFirm = s.toFirm && s.toFirm !== SELF && s.lines.some((l) => { const b = ctx.root.blocks.find((x) => x.id === l.blockId); return b && firmOf(b, ctx.root.settings) === s.toFirm; });
  const mixed = s.toFirm && !ctx.firm && new Set(s.lines.map((l) => { const b = ctx.root.blocks.find((x) => x.id === l.blockId); return b ? firmOf(b, ctx.root.settings) : ""; })).size > 1;
  const twoFirms = group && !s.toFirm && new Set(s.lines.map(holderOf).filter(Boolean)).size > 1;
  const dupNo = !!s.invoiceNo.trim() && ctx.root.sales.some((x) => x.id !== s.id && x.invoiceNo.trim().toUpperCase() === s.invoiceNo.trim().toUpperCase() && firmOf(x, ctx.root.settings) === firmOf(initial ?? { firmId: s.firmId || biller || ctx.firm?.id }, ctx.root.settings));
  const err = saleMissing(s, { blocks: sellBlocks }) || (dupNo ? `Invoice no. ${s.invoiceNo.trim()} is already used` : "") || (s.toFirm && s.lines.some((l) => !l.blockId) ? "Invoices to your own firm carry blocks. Send slab lots with Send to firm on the lot." : "") || (sameFirm ? `A block on this bill is already with ${toFirm?.name}` : "") || (twoFirms ? "This bill has stone of two firms. Each firm has its own GSTIN: make one invoice for each" : "") || (mixed ? "Blocks of one firm per invoice: pick the firm on top, or bill them separately" : "") || (s.lines.some((l) => l.slabIds && !l.slabIds.length) ? "Enter the number of slabs for each lot" : clash ? `Slab ${clash.lot?.slabs?.find((y) => y.id === clash.id)?.no ?? ""} is reserved for ${db.parties.find((p) => p.id === clash.r!.customerId)?.company ?? "another customer"}` : s.lines.some((l) => !l.blockId && l.sqft > avail(l.lotId)) ? "More sq ft than in stock" : "");
  const isBlockSale = s.lines.some((l) => l.blockId);
  // Credit limit: what the customer already owes across the group, plus this bill.
  const owes = useMemo(() => (c && !c.ownFirm && c.creditLimit > 0 ? Math.max(0, ledgerOf(ctx.root, c, "customer").balance - (initial ? Math.round(saleTotals(initial, db.settings.state, c.state || db.settings.state).total) : 0)) : 0), [c, ctx.root, initial, db.settings.state]);
  const overLimit = !!c && c.creditLimit > 0 && !self && owes + t.total > c.creditLimit;

  const save = () => {
    const out: Sale = { ...s, id: s.id || uid(), ...(self ? { paid: true, paidOn: s.date, gstRate: 0 } : {}) };
    // Group view: the firm that held the block is the one billing it.
    if (out.toFirm && !out.firmId && !ctx.firm && ctx.firms.length > 1) { const f = pickedFirm(out.lines); if (f) out.firmId = f; }
    if (group && !out.firmId && biller) out.firmId = biller;
    if (!out.toFirm) delete out.toFirm;
    update((d) => {
      // The own firm becomes a customer in Masters the first time it is billed, with its GSTIN and address.
      if (out.toFirm && !out.customerId) {
        const f = firmsOf(d.settings).find((x) => x.id === out.toFirm);
        const p: Party = { ...emptyParty("customer"), id: uid(), ownFirm: out.toFirm, company: f?.name ?? `${d.settings.company} · manufacturing unit`, gstin: f ? f.gstin : d.settings.gstin, billing: f?.address ?? d.settings.address, city: f?.city ?? d.settings.city, state: f?.state ?? d.settings.state, pincode: f?.pincode ?? d.settings.pincode ?? "", phone: f?.phone ?? d.settings.phone, createdAt: today(), creditDays: 0, notes: "Own firm, added by an invoice to yourself" };
        d.parties.push(p);
        out.customerId = p.id;
      }
      for (const l of initial?.lines ?? []) release(d, l, initial ?? undefined);
      for (const l of out.lines) take(d, l, out.id, out);
      const i = d.sales.findIndex((x) => x.id === out.id);
      if (i >= 0) d.sales[i] = out; else d.sales.push(out);
      if (quote) { const q = (d.quotes ?? []).find((x) => x.id === quote.id); if (q) { q.status = "billed"; q.saleId = out.id; q.customerId = out.customerId; } }
    });
    discardDraft();
    onSaved(out);
  };
  const del = () => {
    if (!initial) return;
    update((d) => { deleteSale(d, initial); });
    onClose();
  };
  const addBlock = (id: string) => {
    const b = db.blocks.find((x) => x.id === id);
    if (!b) return;
    setS({ ...s, hsn: b.stoneType === "granite" ? "2516" : "2515", gstRate: s.lines.length ? s.gstRate : 5, lines: [...s.lines, { lotId: "", blockId: id, sqft: b.tonnes || b.billedTonnes, rate: 0 }] });
  };

  useEffect(() => { if (blockFor && !initial && db.blocks.some((b) => b.id === blockFor)) addBlock(blockFor); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Drawer open wide page title={initial ? `Invoice ${initial.invoiceNo}` : "New sale"} sub={C ? "Pick lots or blocks. Prices below cost are flagged before you bill." : "Pick lots or blocks from stock."} onClose={onClose}
      footer={<><button className="btn btn-primary" disabled={Boolean(err)} onClick={save}>{initial ? "Save" : "Save and view invoice"}</button><button className="btn btn-quiet" onClick={() => { discardDraft(); onClose(); }}>Cancel</button>{err && <span className="text-sm text-ink-3">{err}</span>}{initial && ctx.admin && <DelButton label="Cancel invoice" why={saleWhy(ctx.root, initial)} onYes={del} />}</>}>
      {overLimit && <div className="mb-4"><Note tone="warn">{c!.company} already owes {rs(owes)}. With this bill of {rs(t.total)} it comes to {rs(owes + t.total)}, over their credit limit of {rs(c!.creditLimit)} by {rs(owes + t.total - c!.creditLimit)}. Take an advance, or check with the owner before dispatch.</Note></div>}
      {group && biller && !s.toFirm && <div className="mb-4"><Note><span>{`This bill is from ${firmsOf(ctx.root.settings).find((f) => f.id === biller)?.name ?? ""}, which owns this stone.`}</span></Note></div>}
      {quote && <div className="mb-4"><Note tone={made?.gone ? "warn" : "good"}><span>{`From quotation ${quote.no}.`}</span> {made?.gone ? "Some of it has been sold or reserved since: only what is free was filled in. Check the quantities." : "Everything is filled in. Check it and save."}</Note></div>}
      <Section title="Bill to" aside={canAddCust ? <button type="button" className="btn btn-quiet btn-sm" onClick={() => addCustomer()}><Plus size={14} />Add customer</button> : undefined}>
        <Grid cols={3}>
          <F label="Customer *" span={2} hint={s.toFirm ? (self ? "Same firm, same GSTIN: printed as a delivery challan, no GST. The block moves into your unit's godown." : `${toFirm?.gstin || "No GSTIN"} · the block moves to ${toFirm?.name ?? "that firm"} on saving`) : c ? (c.intl ? `Export · ${c.country} · ${c.creditDays} days credit` : `${c.gstin || "No GSTIN"} · ${STATES[c.state] ?? ""} · ${c.creditDays} days credit`) : undefined}><Pick align="left" onPick={(v) => pickCustomer(v)} placeholder={s.toFirm ? (ownFirms.find((o) => o.v === `firm:${s.toFirm}`)?.l ?? "Own firm") : c ? `${c.company}${c.intl ? ` · ${c.country} (export)` : c.city ? ` · ${c.city}` : ""}` : "Choose customer"} search="Search name, city, GSTIN, mobile…" empty={canAddCust ? "No customer found. Add as new below." : "No customer found"} onAdd={canAddCust ? addCustomer : undefined} addLabel="Add new customer" options={[...ownFirms, ...customers.filter((p) => !p.intl).map((p) => ({ v: p.id, l: p.company, sub: [p.city, p.gstin].filter(Boolean).join(" · "), find: p.phone })), ...customers.filter((p) => p.intl).map((p) => ({ v: p.id, l: p.company, sub: `${p.country} (export)`, find: p.phone }))]} /></F>
          <F label="Invoice date *"><TextIn type="date" value={s.date} onChange={(v) => setS({ ...s, date: v })} /></F>
          <F label={self ? "Challan no. *" : "Invoice no. *"} hint={initial ? undefined : !db.sales.length && !db.settings.firstInvoiceNo?.trim() ? "Your first invoice: type your own number if you already bill in a series. Later invoices follow it (or set it in Settings → Numbering)." : "Next in your series. You can type a different number."} err={dupNo ? "This number is already used" : undefined}><TextIn value={s.invoiceNo} onChange={(v) => setS({ ...s, invoiceNo: v })} /></F>
          <F label="HSN *"><Sel value={s.hsn} onChange={(v) => setS({ ...s, hsn: v, gstRate: v === "6802" ? 18 : s.gstRate })} options={[{ v: "6802", l: "6802 · worked slabs & tiles" }, { v: "2515", l: "2515 · marble blocks / rough" }, { v: "2516", l: "2516 · granite blocks / rough" }]} /></F>
          <F label={c?.intl ? "IGST rate *" : "GST rate *"}>{self ? <div className="field">No GST · stock move</div> : c?.intl && s.lut ? <div className="field">0% under LUT</div> : <NumIn value={s.gstRate} onChange={(v) => setS({ ...s, gstRate: v })} suffix="%" />}</F>
        </Grid>
        {c?.intl && (
          <div className="mt-3 rounded-2xl bg-surface p-4">
            <div className="font-medium">Export sale to {c.country}</div>
            <label className="mt-2 flex items-start gap-2.5 text-[0.9rem]">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--accent)]" checked={!!s.lut} onChange={(e) => setS({ ...s, lut: e.target.checked, gstRate: e.target.checked ? 0 : 18 })} />
              <span>Export under LUT, without paying IGST<span className="block text-[0.8rem] text-ink-3">Untick to pay IGST and claim it back as a refund.</span></span>
            </label>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <F label="Port of loading"><Sel value={s.port ?? ""} onChange={(v) => setS({ ...s, port: v })} placeholder="Choose port" options={PORTS.map((x) => ({ v: x.name, l: x.name }))} /></F>
              <F label="Shipping bill no." hint="Fill after the CHA files it"><TextIn value={s.sbNo ?? ""} onChange={(v) => setS({ ...s, sbNo: v })} upper /></F>
            </div>
          </div>
        )}
        {resMissing.length > 0 && <div className="mt-3"><Note tone="good"><span className="flex flex-wrap items-center gap-2">{resMissing.reduce((a, r) => a + (r.slabIds?.length ?? 0), 0)} slabs ({n2(resMissing.reduce((a, r) => a + r.sqft, 0))} sq ft) are reserved for this customer.<button type="button" className="btn btn-quiet btn-sm" onClick={() => setS((x) => ({ ...x, lines: withReserved(x.lines.filter((l) => !l.blockId), resLines, db.lots) }))}>Add reserved slabs</button></span></Note></div>}
        {c && checkGstin(c.gstin).ok === false && c.gstin && <div className="mt-3"><Note tone="warn">This customer’s GSTIN looks wrong: {checkGstin(c.gstin).msg}. Fix it in Customers before you file GSTR-1.</Note></div>}
      </Section>
      <Section title={isBlockSale ? "Blocks" : "Slabs"} aside={
        <div className="flex flex-wrap gap-2">
          {!isBlockSale && !s.toFirm && <Pick onPick={(id) => setS({ ...s, lines: [...s.lines, { lotId: id, sqft: 0, rate: db.lots.find((l) => l.id === id)?.listRate ?? 0, ...(db.lots.find((l) => l.id === id)?.slabs?.length ? { slabIds: [] } : {}) }] })} placeholder="+ Add lot" search="Search lot, block, variety…" empty="No lot matches" options={lotsAvail.filter((l) => !s.lines.some((x) => x.lotId === l.id)).map((l) => { const bno = ctx.root.blocks.find((b) => b.id === l.blockId)?.no; return { v: l.id, l: `${l.lotNo} · ${l.variety} ${l.thicknessMm} mm`, sub: `${l.slabs?.length ? freeCount(l) : slabCount(l)} slabs · ${n0(sellableSqft(l, s.customerId))} sq ft${bno ? ` · block ${bno}` : ""} · ${l.site === "depot" ? "depot" : "unit"} ${l.location}`, find: `${bno ?? ""} ${l.finish} ${l.grade} ${lotAliases(ctx.root, l).join(" ")}` }; })} />}
          {sellBlocks && (isBlockSale || !s.lines.length) && <Pick onPick={addBlock} placeholder="+ Add block" search="Search block, variety…" empty="No block matches" options={blocksAvail.filter((b) => !s.lines.some((x) => x.blockId === b.id)).map((b: Block) => ({ v: b.id, l: `${b.no} · ${b.variety}`, sub: `${nt(b.tonnes || b.billedTonnes)} t · ${STATUS_LABEL[b.status]}`, find: (b.aliases ?? []).join(" ") }))} />}
        </div>}>
        {!s.lines.length && <div className="rounded-xl bg-surface px-4 py-6 text-center text-ink-3">Add a lot{sellBlocks ? " or a block" : ""} from the list above.</div>}
        {!isBlockSale && !s.toFirm && heldAtUnit > 0 && <p className="mb-2 text-[0.82rem] text-ink-3">{heldAtUnit} lot{heldAtUnit > 1 ? "s are" : " is"} still at the unit. Slabs are sold from distribution: send them on from Inventory → Slabs first.</p>}
        <div className="space-y-2">
          {s.lines.map((ln, i) => {
            const lot = db.lots.find((l) => l.id === ln.lotId);
            const b = db.blocks.find((x) => x.id === ln.blockId);
            const unitCost = b ? blockCost(b) / Math.max(0.01, ln.sqft) : lot ? lotUnit(ctx.root, lot) : 0;
            const below = C && ln.rate > 0 && (ln.tonnes != null && ln.sqft ? lineValue(ln) / ln.sqft : ln.rate) < unitCost;
            return (
              <div key={ln.lotId || ln.blockId} className={`grid items-end gap-2 rounded-xl bg-surface p-3 ${s.toFirm ? "sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]" : "sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"}`}>
                {b ? <div><div className="font-medium">Block {b.no} · {b.variety}</div><div className="text-[0.8rem] text-ink-3">{b.l ? sizeText([b.l, b.w, b.h], dimU) : "Size not entered"}{C && !(isDirectBlock(b) && !unitCost) ? ` · cost ${rs(unitCost)}/t` : ""}</div></div>
                  : <div><div className="font-medium">{lot?.lotNo} · {lot?.variety}</div><div className="text-[0.8rem] text-ink-3">{lot?.thicknessMm} mm {lot?.finish} · {n0(lot?.slabs?.length ? sellableSqft(lot, s.customerId) : avail(ln.lotId))} sq ft available{C && lot && !(isDirect(lot) && !lot.cost) ? ` · cost ${rs2(lotUnit(ctx.root, lot))}` : ""}</div></div>}
                {lot?.slabs?.length ? (() => {
                  const own = Math.round(lot.slabs!.filter((y) => ln.slabIds?.includes(y.id)).reduce((a, y) => a + y.sqft, 0) * 100) / 100;
                  const setSq = (v: number, measured: boolean) => setS({ ...s, lines: s.lines.map((x, j) => j === i ? { ...x, sqft: v, measured: measured || undefined, ...(x.tonnes != null ? { tonnes: lotTonnes(lot, v, db.settings.density) } : {}) } : x) });
                  const diff = Math.round((ln.sqft - own) * 100) / 100;
                  return <F label="Sq ft" hint={ln.measured && own ? <>{`Slabs ${n2(own)} sq ft${diff ? ` · measured ${diff > 0 ? "+" : ""}${n2(diff)}` : ""}`} · <button type="button" className="underline" onClick={() => setSq(own, false)}>Use the slabs&apos; sq ft</button></> : own ? "From the slabs picked. Type it if measured differently." : undefined}><NumIn value={ln.sqft} onChange={(v) => setSq(v, true)} suffix="sq ft" /></F>;
                })() : <F label={b ? "Tonnes *" : "Sq ft *"} err={!b && ln.sqft > avail(ln.lotId) ? "Exceeds stock" : undefined}><NumIn value={ln.sqft} onChange={(v) => setS({ ...s, lines: s.lines.map((x, j) => j === i ? { ...x, sqft: v, ...(x.tonnes != null && lot ? { tonnes: lotTonnes(lot, v, db.settings.density) } : {}) } : x) })} /></F>}
                <F label={`${self ? "Value rate" : ln.tonnes != null ? "Rate per tonne" : "Rate"}${moneyShown() ? " *" : ""}`} hint={self && b ? "Usually the block's cost per tonne" : undefined} err={below && !self ? "Below cost" : undefined}><NumIn value={ln.rate} onChange={(v) => setS({ ...s, lines: s.lines.map((x, j) => j === i ? { ...x, rate: v } : x) })} suffix={b || ln.tonnes != null ? "₹/t" : "₹/sq ft"} /></F>
                {!s.toFirm && moneyShown() && <F label="Actual rate" hint={lineCash(ln) ? <>Cash part {rs(lineCash(ln))}</> : "If more than billed"} err={ln.actualRate && ln.actualRate < ln.rate ? "Below the billed rate" : undefined}><NumIn value={ln.actualRate ?? 0} onChange={(v) => setS({ ...s, lines: s.lines.map((x, j) => { if (j !== i) return x; const { actualRate: _a, ...rest } = x; void _a; return v > 0 ? { ...rest, actualRate: v } : rest; }) })} suffix={b || ln.tonnes != null ? "₹/t" : "₹/sq ft"} /></F>}
                <button className="btn btn-quiet btn-sm !px-2" aria-label="Remove line" onClick={() => setS({ ...s, lines: s.lines.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>
                {lot?.slabs?.length ? <SlabCount lot={lot} saleId={s.id} customerId={s.customerId} line={ln} onChange={(slabIds) => setS({ ...s, lines: s.lines.map((x, j) => { if (j !== i) return x; const sq = x.measured ? x.sqft : Math.round(lot.slabs!.filter((y) => slabIds.includes(y.id)).reduce((a, y) => a + y.sqft, 0) * 100) / 100; return { ...x, slabIds, sqft: sq, ...(x.tonnes != null ? { tonnes: lotTonnes(lot, sq, db.settings.density) } : {}) }; }) })} /> : null}
                {lot && <div className={`flex flex-wrap items-center gap-2 ${s.toFirm ? "sm:col-span-4" : "sm:col-span-5"}`}>
                  <span className="text-[0.8rem] text-ink-3">Bill by</span>
                  <button type="button" className="chip !px-2.5 !py-1 text-[0.78rem]" data-on={ln.tonnes == null} onClick={() => setS({ ...s, lines: s.lines.map((x, j) => { if (j !== i) return x; const { tonnes: _t, ...rest } = x; void _t; return rest; }) })}>sq ft</button>
                  <button type="button" className="chip !px-2.5 !py-1 text-[0.78rem]" data-on={ln.tonnes != null} onClick={() => setS({ ...s, lines: s.lines.map((x, j) => j === i ? { ...x, tonnes: lotTonnes(lot, x.sqft, db.settings.density), rate: 0 } : x) })}>tonne</button>
                  {ln.tonnes != null && <><div className="w-36"><NumIn value={ln.tonnes} onChange={(v) => setS({ ...s, lines: s.lines.map((x, j) => j === i ? { ...x, tonnes: v } : x) })} suffix="t" /></div><span className="text-[0.78rem] text-ink-3">{lot.kgSqft ? <>From the weight entered for this lot; type the weighbridge figure if you have it.</> : <>Worked out from {n2(ln.sqft)} sq ft × {lot.thicknessMm} mm × {db.settings.density} t/m³; type the weighbridge figure if you have it.</>}{ln.rate && ln.sqft ? ` = ${rs2(lineValue(ln) / ln.sqft)}/sq ft` : ""}</span></>}
                </div>}
              </div>
            );
          })}
        </div>
      </Section>
      <Section title="Dispatch">
        <Grid cols={3}>
          <F label="Freight charged" hint={s.freightBy === "customer" ? "Not on this bill" : (() => { const t = s.lines.filter((l) => l.blockId).reduce((a, l) => a + l.sqft, 0); return t && s.freight ? `${rs(s.freight / t)} per tonne` : undefined; })()}><NumIn value={s.freightBy === "customer" ? 0 : s.freight} onChange={(v) => setS({ ...s, freight: v })} suffix="₹" /></F>
          <F label="Vehicle no."><TextIn value={s.vehicleNo} onChange={(v) => setS({ ...s, vehicleNo: v })} upper /></F>
          <F label="Distance" hint={c?.intl ? "Up to the port, for the e-way bill" : "For the e-way bill"}><NumIn value={s.distanceKm ?? 0} onChange={(v) => setS({ ...s, distanceKm: v })} suffix="km" /></F>
          <F label="Transporter" span={2}><Sel value={s.transporterId ?? ""} onChange={(v) => setS({ ...s, transporterId: v })} placeholder="Own vehicle / not set" options={transporters.map((p) => ({ v: p.id, l: `${p.company}${p.gstin ? ` · ${p.gstin}` : ""}` }))} /></F>
          <F label="e-Way bill no."><TextIn value={s.ewayBill} onChange={(v) => setS({ ...s, ewayBill: v })} /></F>
          <F label="Notes" span={3}><Area value={s.notes} onChange={(v) => setS({ ...s, notes: v })} /></F>
        </Grid>
        <label className="mt-3 flex items-start gap-2.5 text-[0.88rem]">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={s.freightBy === "customer"} onChange={(e) => setS({ ...s, freightBy: e.target.checked ? "customer" : "us", freight: e.target.checked ? 0 : s.freight })} />
          <span>No freight on this bill<span className="block text-[0.78rem] text-ink-3">Customer&apos;s own vehicle (ex-works), or freight already in the rate.</span></span>
        </label>
      </Section>
      <Section title="Totals">
        <div className="rounded-2xl bg-surface p-4 text-[0.9rem]">
          <Row l="Taxable value" v={rs(t.taxable)} />
          {t.inter ? <Row l={`IGST ${s.gstRate}%`} v={rs(t.igst)} /> : <><Row l={`CGST ${s.gstRate / 2}%`} v={rs(t.cgst)} /><Row l={`SGST ${s.gstRate / 2}%`} v={rs(t.sgst)} /></>}
          {Math.abs(Math.round(t.total) - t.total) >= 0.005 && <Row l="Round off" v={`${Math.round(t.total) - t.total > 0 ? "+" : "−"}${rs2(Math.abs(Math.round(t.total) - t.total))}`} />}
          <div className="mt-1 flex justify-between border-t border-surface-2 pt-2 font-semibold"><span>Invoice total</span><span className="num">{rs(t.total)}</span></div>
          {!s.toFirm && cashPart(s) > 0 && <div className="mt-1 flex justify-between text-ink-2"><span>Cash part, not on the bill (goes to cash dues)</span><span className="num">{rs(cashPart(s))}</span></div>}
          {C && <div className="mt-1 flex justify-between text-ink-2"><span>Stock cost · margin</span><span className="num">{rs(cost)} · {saleEarned(s) ? `${Math.round(((saleEarned(s) - cost) / saleEarned(s)) * 100)}%` : "—"}</span></div>}
          {t.taxable > 50000 && !s.ewayBill && <div className="mt-3"><Note tone="warn">Goods above ₹50,000 need an e-way bill before the vehicle leaves. Make the file from the invoice screen after saving.</Note></div>}
        </div>
      </Section>
      {newCust && <PartyForm initial={newCust} can inUse={false} onSave={saveCustomer} onClose={() => setNewCust(null)} />}
    </Drawer>
  );
}

const Row = ({ l, v }: { l: string; v: string }) => <div className="flex justify-between py-1 text-ink-2"><span>{l}</span><span className="num text-ink">{v}</span></div>;

function dl(name: string, data: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function EDocs({ ctx, sale }: { ctx: Ctx; sale: Sale }) {
  const { update } = ctx;
  const db = !ctx.firm && ctx.firms.length > 1 ? scope(ctx.root, firmOf(sale, ctx.root.settings)) : ctx.db;
  const p = db.parties.find((x) => x.id === sale.customerId);
  const t = saleTotals(sale, db.settings.state, p?.state ?? db.settings.state);
  const can = ctx.edit("sales");
  const [irn, setIrn] = useState(sale.irn ?? "");
  const [ack, setAck] = useState(sale.ackNo ?? "");
  const [ackDate, setAckDate] = useState(sale.ackDate ?? "");
  const [ewb, setEwb] = useState(sale.ewayBill ?? "");
  const pe = checks(db, sale, p, "einv");
  const pw = checks(db, sale, p, "ewb");
  const safe = sale.invoiceNo.replace(/[^\w-]+/g, "_");
  const save = () => update((d) => { const x = d.sales.find((y) => y.id === sale.id); if (x) { x.irn = irn.trim(); x.ackNo = ack.trim(); x.ackDate = ackDate; x.ewayBill = ewb.trim(); } });
  return (
    <div className="no-print mb-5 rounded-2xl bg-surface p-4">
      <div className="font-medium">GST e-invoice and e-way bill</div>
      <p className="mt-1 text-[0.86rem] text-ink-2">Download the file, upload it on the government portal or through your GST software, then type the numbers you get back.{t.taxable > 50000 ? " This invoice is above ₹50,000, so the vehicle needs an e-way bill." : ""}</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div>
          <button className="btn btn-quiet btn-sm" disabled={pe.length > 0} onClick={() => dl(`einvoice_${safe}.json`, [eInvoice(db, sale)])}><Download size={14} />e-Invoice file (IRP 1.1)</button>
          {pe.length > 0 && <ul className="mt-2 list-disc pl-5 text-[0.8rem] text-warn">{pe.map((x) => <li key={x}>{x}</li>)}</ul>}
          <p className="mt-1.5 text-[0.78rem] text-ink-3">Needed when your turnover crossed ₹5 crore in any year since 2017-18. With vehicle and distance filled, the IRN also makes the e-way bill.</p>
        </div>
        <div>
          <button className="btn btn-quiet btn-sm" disabled={pw.length > 0} onClick={() => dl(`ewaybill_${safe}.json`, eWayBill(db, sale))}><Download size={14} />e-Way bill file</button>
          {pw.length > 0 && <ul className="mt-2 list-disc pl-5 text-[0.8rem] text-warn">{pw.map((x) => <li key={x}>{x}</li>)}</ul>}
          <p className="mt-1.5 text-[0.78rem] text-ink-3">For ewaybillgst.gov.in → e-Waybill → Generate Bulk. Use it when the invoice is not e-invoiced.</p>
        </div>
      </div>
      {can && (
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <F label="IRN"><TextIn value={irn} onChange={setIrn} /></F>
          <F label="Ack no."><TextIn value={ack} onChange={setAck} /></F>
          <F label="Ack date"><TextIn type="date" value={ackDate} onChange={setAckDate} /></F>
          <F label="e-Way bill no."><TextIn value={ewb} onChange={setEwb} /></F>
        </div>
      )}
      {can && <button className="btn btn-primary btn-sm mt-3" onClick={() => { save(); ctx.say("Saved on the invoice", "good"); }}>Save numbers</button>}
    </div>
  );
}

/** Quantities on the invoice to 2 decimals, so quantity × rate adds up to the amount printed. */
const qty2 = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Invoice({ ctx, sale, state, open, onEdit, onClose }: { ctx: Ctx; sale: Sale; state: string; open: (s: Sale) => number; onEdit?: (s: Sale) => void; onClose: () => void }) {
  const { db } = ctx;
  const phone = usePhone();
  // In the group view, print the name, GSTIN and address of the firm that billed it.
  const S = !ctx.firm && ctx.firms.length > 1 ? scope(ctx.root, firmOf(sale, ctx.root.settings)).settings : db.settings;
  const c = db.parties.find((p) => p.id === sale.customerId) as Party | undefined;
  const t = saleTotals(sale, S.state, c?.state ?? S.state);
  const fileNo = `invoice-${sale.invoiceNo.replace(/[^\w-]+/g, "_")}`;
  return (
    <Drawer open wide title={isInternal(sale) ? `Delivery challan ${sale.invoiceNo}` : `${c?.intl ? "Export" : "Tax"} invoice ${sale.invoiceNo}`} onClose={onClose}
      footer={<><button className="btn btn-primary" onClick={() => window.print()}><Printer size={15} />Print or save PDF</button>{onEdit && <button className="btn btn-quiet" onClick={() => onEdit(sale)}><Pencil size={15} />Edit</button>}{!phone && <ExportMenu label="Export Excel / PDF" up items={[
        { label: "Excel (.xlsx)", run: () => downloadXlsx(fileNo, [saleLinesSheet(ctx.root, [sale]), salesSheet(ctx.root, [sale], { state: () => state, open })]) },
        { label: "PDF", run: async () => { const el = document.querySelector<HTMLElement>(".print-area"); if (el) saveFile(await pdfOf(el, `${fileNo}.pdf`), `${fileNo}.pdf`); } },
      ]} />}{!isInternal(sale) && <SendInvoiceWhatsApp ctx={ctx} sale={sale} total={Math.round(t.total)} area={() => document.querySelector<HTMLElement>(".print-area")} />}<button className="btn btn-quiet" onClick={onClose}>Close</button></>}>
      {/* e-invoice and e-way files are uploaded to the government sites from a computer. */}
      {!phone && <EDocs ctx={ctx} sale={sale} />}
      <div className="print-area rounded-2xl bg-white p-6 max-sm:p-4 text-[13px] text-black">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/15 pb-4">
          <div>
            <div className="text-lg font-bold">{S.company}</div>
            <div>{S.address}</div>
            <div>{S.city}{S.pincode ? ` ${S.pincode}` : ""}, {STATES[S.state]}</div>
            <div>GSTIN: {S.gstin}</div>
          </div>
          <div className="text-right">
            <div className="text-base font-bold">{isInternal(sale) ? "DELIVERY CHALLAN" : c?.intl ? "EXPORT INVOICE" : "TAX INVOICE"}</div>
            <div>No. {sale.invoiceNo}</div>
            <div>Date {dmy(sale.date)}</div>
            <div>Place of supply: {c?.intl ? `Outside India · ${c.country} (96)` : `${STATES[c?.state ?? S.state]} (${c?.state ?? S.state})`}</div>
          </div>
        </div>
        {sale.irn && <div className="border-b border-black/15 py-2 text-[11px]"><b>IRN</b> {sale.irn}{sale.ackNo ? ` · Ack ${sale.ackNo}` : ""}{sale.ackDate ? ` dt ${dmy(sale.ackDate)}` : ""}</div>}
        <div className="grid gap-4 border-b border-black/15 py-4 sm:grid-cols-2">
          <div>
            <div className="font-semibold">Bill to</div>
            <div>{c?.company}</div>
            <div>{c?.billing}{c?.city ? `, ${c.city}` : ""}{c?.pincode ? ` ${c.pincode}` : ""}</div>
            {c?.intl ? <div>{c.country}{c.pan ? ` · Tax no. ${c.pan}` : ""}</div> : <div>GSTIN: {c?.gstin || "Unregistered"}</div>}
            {c?.phone && <div>Ph: {c.phone}</div>}
          </div>
          <div>
            <div className="font-semibold">Ship to</div>
            <div>{c?.shipping || `${c?.billing ?? ""}${c?.city ? `, ${c.city}` : ""}`}</div>
            <div>Vehicle: {sale.vehicleNo || "—"}</div>
            <div>e-Way bill: {sale.ewayBill || "—"}</div>
            {c?.intl && <div>Port of loading: {sale.port || "—"}{sale.sbNo ? ` · SB ${sale.sbNo}` : ""}</div>}
          </div>
        </div>
        {c?.intl && <div className="border-b border-black/15 py-2 font-semibold">{sale.lut ? "Supply meant for export under LUT without payment of IGST" : "Supply meant for export on payment of IGST"}</div>}
        <table className="mt-3 w-full">
          <thead><tr className="border-b border-black/15 text-left"><th className="py-1.5">#</th><th>Description</th><th className="paper-wide">HSN</th><th className="text-right">Qty</th><th className="paper-wide text-right">Rate</th><th className="text-right">Amount</th></tr></thead>
          <tbody>
            {sale.lines.map((l, i) => {
              const lot = db.lots.find((x) => x.id === l.lotId);
              const b = db.blocks.find((x) => x.id === l.blockId);
              const desc = b ? `${b.variety} ${b.stoneType} rough block no. ${b.no}, ${b.l}×${b.w}×${b.h} cm` : `${lot?.variety} ${lot?.stoneType} slabs, ${lot?.thicknessMm} mm ${lot?.finish?.toLowerCase()} (lot ${lot?.lotNo}${l.slabIds?.length ? `; ${l.slabIds.length} slab${l.slabIds.length > 1 ? "s" : ""}` : ""})`;
              return <tr key={l.lotId || l.blockId} className="border-b border-black/10"><td className="py-1.5">{i + 1}</td><td>{desc}<div className="paper-phone text-[11px] text-black/60">{`HSN ${sale.hsn} · ${rs2(l.rate)}${l.tonnes != null ? "/t" : ""}`}</div></td><td className="paper-wide">{sale.hsn}</td><td className="whitespace-nowrap pl-2 text-right">{l.tonnes != null ? <>{qty2(l.tonnes)} t<div className="text-[10px] text-black/60">{qty2(l.sqft)} sq ft</div></> : <>{qty2(l.sqft)} {qtyUnit(l)}</>}</td><td className="paper-wide whitespace-nowrap pl-2 text-right">{rs2(l.rate)}{l.tonnes != null ? "/t" : ""}</td><td className="whitespace-nowrap pl-2 text-right">{rs2(lineValue(l))}</td></tr>;
            })}
            {sale.freight > 0 && <tr className="border-b border-black/10"><td className="py-1.5" /><td>Freight</td><td className="paper-wide">9965</td><td /><td className="paper-wide" /><td className="text-right">{rs2(sale.freight)}</td></tr>}
          </tbody>
        </table>
        <div className="ml-auto mt-3 w-full max-w-xs space-y-1">
          <div className="flex justify-between"><span>Taxable value</span><span>{rs2(t.taxable)}</span></div>
          {t.inter ? <div className="flex justify-between"><span>IGST @ {sale.gstRate}%</span><span>{rs2(t.igst)}</span></div> : <><div className="flex justify-between"><span>CGST @ {sale.gstRate / 2}%</span><span>{rs2(t.cgst)}</span></div><div className="flex justify-between"><span>SGST @ {sale.gstRate / 2}%</span><span>{rs2(t.sgst)}</span></div></>}
          {Math.abs(Math.round(t.total) - t.total) >= 0.005 && <div className="flex justify-between"><span>Round off</span><span>{Math.round(t.total) - t.total > 0 ? "+" : "−"}{rs2(Math.abs(Math.round(t.total) - t.total))}</span></div>}
          <div className="flex justify-between border-t border-black/20 pt-1 text-base font-bold"><span>Total</span><span>{rs(t.total)}</span></div>
        </div>
        <div className="mt-3 italic">{inWords(t.total)}</div>
        <div className="mt-8 flex justify-between text-[12px]">
          <div>Goods once sold will not be taken back. Subject to {S.city || "local"} jurisdiction.</div>
          <div className="text-right">For {S.company}<div className="mt-8">Authorised signatory</div></div>
        </div>
      </div>
    </Drawer>
  );
}
