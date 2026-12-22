"use client";
import { useMemo, useState } from "react";
import { FileText, Pencil, Plus, Printer, ReceiptText, Trash2 } from "lucide-react";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { STATES, dmy, inWords, n0, n2, rs, rs2, lineValue, today } from "@/lib/stone/calc";
import { inStock } from "@/lib/stone/godowns";
import { lotSellable } from "@/lib/stone/flow";
import { blankQuote, lineText, quoteLine, quoteMessage, quoteMissing, quoteParty, quoteSettings, quoteState, quoteTotals, type QuoteState } from "@/lib/stone/quotes";
import { addDays, sellableSqft, sellableTo } from "@/lib/stone/reserve";
import { waLink, waNumber } from "@/lib/stone/whatsapp";
import { save as saveFile } from "@/lib/stone/sheetExport";
import type { Quote, SaleLine } from "@/lib/stone/types";
import { uiLang } from "./WhatsApp";
import type { Ctx } from "./StoneApp";
import { SlabCount } from "./SlabCount";
import { fileSrc } from "./files";
import { pdfOf } from "./WhatsApp";
import { Area, Badge, DelButton, Drawer, Empty, F, Filter, Grid, Note, NumIn, Pick, Section, Sel, Table, TextIn, sizeText, useDimUnit, type Col } from "./ui";

const LABEL: Record<QuoteState, { l: string; tone: "plain" | "good" | "warn" | "neg" | "info" }> = { draft: { l: "Not sent", tone: "info" }, sent: { l: "Sent", tone: "warn" }, expired: { l: "Expired", tone: "neg" }, billed: { l: "Invoiced", tone: "good" }, lost: { l: "Not taken", tone: "plain" } };
export const QuoteBadge = ({ q }: { q: Quote }) => { const s = LABEL[quoteState(q)]; return <Badge tone={s.tone}>{s.l}</Badge>; };

export const saveQuote = (ctx: Ctx, q: Quote) => {
  const out: Quote = { ...q, by: q.by ?? ctx.me?.name, said: q.lines.map((l, i) => { const t = lineText(ctx.root, l, q.said?.[i]); return { name: t.name, spec: t.spec }; }) };
  ctx.update((d) => { const xs = (d.quotes ??= []), i = xs.findIndex((x) => x.id === out.id); if (i >= 0) xs[i] = out; else xs.push(out); if (ctx.edit("settings")) d.settings.quoteTerms = out.terms; });
  return out;
};

/** Write or change a quotation. Nothing here touches stock. */
export function QuoteForm({ ctx, initial, page, onClose, onSaved }: { ctx: Ctx; initial: Quote | null; page?: boolean; onClose: () => void; onSaved: (q: Quote) => void }) {
  const [dimU] = useDimUnit(), db = ctx.root;
  const [q, setQ] = useState<Quote>(() => (initial ? structuredClone(initial) : { ...blankQuote(db), ...(ctx.firm ? { firmId: ctx.firm.id } : {}) }));
  const saved = !!initial && (db.quotes ?? []).some((x) => x.id === initial.id);
  const to = (p: Partial<Quote["to"]>) => setQ((x) => ({ ...x, to: { ...x.to, ...p } }));
  const line = (i: number, p: Partial<SaleLine>) => setQ((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) }));
  const customers = ctx.db.parties.filter((p) => p.kind === "customer" && !p.ownFirm), party = quoteParty(db, q);
  const block = q.lines.some((l) => l.blockId), t = quoteTotals(db, q), dup = (db.quotes ?? []).some((x) => x.id !== q.id && x.no.trim().toUpperCase() === q.no.trim().toUpperCase());
  const err = quoteMissing(q) || (!q.no.trim() ? "Enter a quotation number" : dup ? `${q.no.trim()} is already used` : "");
  const lots = ctx.db.lots.filter((l) => lotSellable(l, db) && sellableSqft(l, party?.id ?? "") > 0 && !q.lines.some((x) => x.lotId === l.id));
  const blocks = ctx.db.blocks.filter((b) => inStock(b) && !q.lines.some((x) => x.blockId === b.id));
  const add = (kind: "slab" | "block", id: string) => { const l = quoteLine(db, kind, id, {}, party?.id); if (!l) return; const b = kind === "block" ? db.blocks.find((x) => x.id === id) : undefined; setQ((x) => ({ ...x, lines: [...x.lines, l], ...(b && !x.lines.length ? { hsn: b.stoneType === "granite" ? "2516" : "2515", gstRate: 5 } : !b && !x.lines.length ? { hsn: "6802", gstRate: 18 } : {}) })); };
  return (
    <Drawer open wide page={page} title={saved ? `Quotation ${initial!.no}` : "New quotation"} sub="A price held for a few days. Stock moves only when you make the invoice." onClose={onClose}
      footer={<><button className="btn btn-primary" disabled={!!err} onClick={() => onSaved(saveQuote(ctx, { ...q, no: q.no.trim() }))}>Save and view</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-ink-3">{err}</span>}{saved && <DelButton onYes={() => { ctx.update((d) => { d.quotes = (d.quotes ?? []).filter((x) => x.id !== q.id); }); ctx.say("Quotation deleted", "good"); onClose(); }} />}</>}>
      <Section title="For" aside={customers.length ? <Pick placeholder="Pick a customer" search="Search name, city, phone…" empty="No customer matches" onPick={(id) => { const p = customers.find((x) => x.id === id); if (p) setQ({ ...q, customerId: p.id, to: { name: p.contact || p.company, company: p.contact && p.contact !== p.company ? p.company : undefined, phone: p.whatsapp || p.phone, email: p.email || undefined, city: p.city, state: p.state, gstin: p.gstin || undefined } }); }} options={customers.map((p) => ({ v: p.id, l: p.company, sub: [p.city, p.phone].filter(Boolean).join(" · "), find: `${p.company} ${p.contact} ${p.city} ${p.phone}` }))} /> : undefined}>
        <Grid cols={3}>
          <F label="Name *"><TextIn value={q.to.name} onChange={(v) => to({ name: v })} /></F>
          <F label="Company"><TextIn value={q.to.company ?? ""} onChange={(v) => to({ company: v || undefined })} /></F>
          <F label="WhatsApp or mobile"><TextIn value={q.to.phone} onChange={(v) => to({ phone: v })} /></F>
          <F label="City"><TextIn value={q.to.city} onChange={(v) => to({ city: v })} /></F>
          <F label="State" hint={t.inter ? "Another state: IGST" : "Your state: CGST and SGST"}><Sel value={q.to.state} onChange={(v) => to({ state: v })} options={Object.entries(STATES).map(([v, l]) => ({ v, l }))} /></F>
          <F label="GSTIN"><TextIn value={q.to.gstin ?? ""} onChange={(v) => to({ gstin: v || undefined })} upper /></F>
          <F label="Quotation no. *"><TextIn value={q.no} onChange={(v) => setQ({ ...q, no: v })} /></F>
          <F label="Date *"><TextIn type="date" value={q.date} onChange={(v) => setQ({ ...q, date: v })} /></F>
          <F label="Valid till *" box hint={<span className="flex flex-wrap gap-x-3">{[3, 7, 15, 30].map((n) => <button key={n} type="button" className="underline underline-offset-2" onClick={() => setQ({ ...q, till: addDays(q.date, n) })}>{n} days</button>)}</span>}><TextIn type="date" value={q.till} onChange={(v) => setQ({ ...q, till: v })} /></F>
        </Grid>
      </Section>
      <Section title={block ? "Blocks" : "Slabs"} aside={<div className="flex flex-wrap gap-2">
        {!block && <Pick placeholder="+ Add lot" search="Search lot, stone…" empty="No lot matches" onPick={(id) => add("slab", id)} options={lots.map((l) => ({ v: l.id, l: `${l.lotNo} · ${l.variety}`, sub: `${l.thicknessMm} mm ${l.finish} · ${n0(sellableSqft(l, party?.id ?? ""))} sq ft free` }))} />}
        {(block || !q.lines.length) && blocks.length > 0 && <Pick placeholder="+ Add block" search="Search block, stone…" empty="No block matches" onPick={(id) => add("block", id)} options={blocks.map((b) => ({ v: b.id, l: `${b.no} · ${b.variety}`, sub: `${n2(b.tonnes || b.billedTonnes || 0)} t` }))} />}
      </div>}>
        {!q.lines.length && <div className="rounded-xl bg-surface px-4 py-6 text-center text-ink-3">Add a lot or a block from the list above.</div>}
        <div className="space-y-2">{q.lines.map((l, i) => {
          const lot = db.lots.find((x) => x.id === l.lotId), b = db.blocks.find((x) => x.id === l.blockId), free = lot?.slabs?.length ? (l.slabIds ?? []).filter((id) => { const s = lot.slabs!.find((y) => y.id === id); return s && sellableTo(lot, s, party?.id ?? ""); }).length : 0;
          return <div key={l.lotId || l.blockId} className="grid items-end gap-3 rounded-xl bg-surface p-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_auto]">
            <div className="self-center"><div className="font-medium">{b ? `Block ${b.no} · ${b.variety}` : `${lot?.lotNo ?? "Lot"} · ${lot?.variety ?? q.said?.[i]?.name ?? ""}`}</div><div className="text-[0.8rem] text-ink-3">{b ? (b.l ? sizeText([b.l, b.w, b.h], dimU) : "Size not entered") : lot ? `${lot.thicknessMm} mm ${lot.finish}` : "No longer in stock"}</div></div>
            <F label={b || l.blockId ? "Tonnes *" : "Sq ft *"}><NumIn value={l.sqft} onChange={(v) => line(i, { sqft: v })} /></F>
            <F label={`${b || l.blockId ? "Rate per tonne" : "Rate per sq ft"} *`}><NumIn value={l.rate} onChange={(v) => line(i, { rate: v })} suffix="₹" /></F>
            <div className="num pb-2.5 text-right font-medium">{rs(lineValue(l))}</div>
            <button className="btn btn-quiet btn-sm !px-2" aria-label="Remove line" onClick={() => setQ({ ...q, lines: q.lines.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>
            {!!lot?.slabs?.length && <SlabCount lot={lot} saleId="" customerId={party?.id ?? ""} line={l} onChange={(ids) => line(i, { slabIds: ids, sqft: Math.round(lot.slabs!.filter((s) => ids.includes(s.id)).reduce((a, s) => a + s.sqft, 0) * 100) / 100 })} />}
            {!!lot?.slabs?.length && !!l.slabIds?.length && free < l.slabIds.length && <p className="text-[0.82rem] text-warn sm:col-span-5">{`${free} of these ${l.slabIds.length} slabs are still free. The invoice will carry only the free ones.`}</p>}
          </div>; })}</div>
      </Section>
      <Section title="Price">
        <Grid cols={3}>
          <F label="Freight" hint="Empty: not included"><NumIn value={q.freight} onChange={(v) => setQ({ ...q, freight: v })} suffix="₹" /></F>
          <F label="GST rate *"><NumIn value={q.gstRate} onChange={(v) => setQ({ ...q, gstRate: v })} suffix="%" /></F>
          <div className="rounded-2xl bg-surface px-4 py-3"><div className="text-[0.8rem] text-ink-2">Total with GST</div><div className="num text-[1.3rem] font-semibold tracking-tight">{rs(Math.round(t.total))}</div></div>
          <F label="Terms" span={3}><Area rows={4} value={q.terms} onChange={(v) => setQ({ ...q, terms: v })} /></F>
          <F label="A note for this buyer" span={3} hint="Printed on the quotation"><Area rows={2} value={q.notes} onChange={(v) => setQ({ ...q, notes: v })} /></F>
        </Grid>
      </Section>
    </Drawer>
  );
}

/** The quotation as the buyer gets it, with one button to send it and one to turn it into the invoice. */
export function QuoteView({ ctx, quote: q, onEdit, onInvoice, onSent, onClose }: { ctx: Ctx; quote: Quote; onEdit?: () => void; onInvoice?: () => void; onSent?: (q: Quote) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false), db = ctx.root, S = quoteSettings(db, q), t = quoteTotals(db, q), file = `quotation-${q.no.replace(/[^\w-]+/g, "_")}.pdf`, state = quoteState(q), number = waNumber(q.to.phone), can = ctx.edit("sales");
  const inv = q.saleId ? db.sales.find((s) => s.id === q.saleId) : undefined, area = () => document.querySelector<HTMLElement>(".print-area");
  const mark = (p: Partial<Quote>) => { const out = { ...q, ...p }; ctx.update((d) => { const x = (d.quotes ?? []).find((y) => y.id === q.id); if (x) Object.assign(x, p); }); return out; };
  const send = async () => {
    setBusy(true);
    const text = quoteMessage(db, q, uiLang());
    let pdf: File | null = null;
    try { const el = area(); if (el) pdf = await pdfOf(el, file); } catch (e) { console.error("quotation pdf", e); }
    setBusy(false);
    const done = () => { if (can && (q.status === "draft" || q.status === "sent")) onSent?.(mark({ status: "sent", sentAt: new Date().toISOString() })); };
    if (pdf && navigator.canShare?.({ files: [pdf] })) {
      try { await navigator.share({ files: [pdf], text, title: `Quotation ${q.no}` }); done(); return; } catch (e) { if ((e as Error).name === "AbortError") return; }
    }
    if (pdf) saveFile(pdf, file);
    window.open(number ? waLink(number, text) : `https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
    done();
    ctx.say(pdf ? "The PDF was saved: attach it in the WhatsApp chat." : "WhatsApp opened with the quotation details.", "plain");
  };
  return (
    <Drawer open wide title={`Quotation ${q.no}`} sub={`${q.to.company || q.to.name} · ${LABEL[state].l}`} onClose={onClose}
      footer={<><button className="btn btn-primary" onClick={send} disabled={busy}><WhatsAppIcon size={15} />{busy ? "Making PDF…" : "Send on WhatsApp"}</button>{onInvoice && can && q.status !== "billed" && <button className="btn btn-quiet" onClick={onInvoice}><ReceiptText size={15} />Make invoice</button>}{inv && <button className="btn btn-quiet" onClick={() => ctx.go("sales", `inv:${inv.id}`)}><ReceiptText size={15} />{`Open invoice ${inv.invoiceNo}`}</button>}<button className="btn btn-quiet" onClick={() => window.print()}><Printer size={15} />Print or save PDF</button>{onEdit && can && q.status !== "billed" && <button className="btn btn-quiet" onClick={onEdit}><Pencil size={15} />Edit</button>}</>}>
      {state === "expired" && <div className="mb-4"><Note tone="warn"><span className="flex flex-wrap items-center gap-3">{`This quotation was valid till ${dmy(q.till)}.`}{can && <button type="button" className="btn btn-quiet btn-sm" onClick={() => { mark({ till: addDays(today(), 7) }); ctx.say("Valid for 7 more days", "good"); }}>Extend by 7 days</button>}</span></Note></div>}
      {can && q.status !== "billed" && <div className="mb-4 flex flex-wrap items-center gap-2 text-[0.88rem] text-ink-2">{q.status === "lost" ? <>Marked as not taken.<button type="button" className="btn btn-quiet btn-sm" onClick={() => mark({ status: q.sentAt ? "sent" : "draft" })}>Reopen</button></> : <><button type="button" className="btn btn-quiet btn-sm" onClick={() => mark(q.status === "sent" ? { status: "lost" } : { status: "sent", sentAt: new Date().toISOString() })}>{q.status === "sent" ? "Mark as not taken" : "Mark as sent"}</button>{q.sentAt && <span>{`Sent ${dmy(q.sentAt.slice(0, 10))}`}</span>}</>}</div>}
      <div className="print-area rounded-2xl bg-white p-6 text-[13px] text-black max-sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/15 pb-4">
          <div><div className="text-lg font-bold">{S.company}</div><div>{S.address}</div><div>{S.city}{S.pincode ? ` ${S.pincode}` : ""}, {STATES[S.state]}</div>{S.gstin && <div>GSTIN: {S.gstin}</div>}{S.phone && <div>Ph: {S.phone}</div>}</div>
          <div className="text-right"><div className="text-base font-bold">QUOTATION</div><div>No. {q.no}</div><div>Date {dmy(q.date)}</div><div>Valid till <b>{dmy(q.till)}</b></div></div>
        </div>
        <div className="border-b border-black/15 py-4"><div className="font-semibold">For</div><div>{q.to.company ? `${q.to.company} (${q.to.name})` : q.to.name}</div>{(q.to.city || q.to.state) && <div>{[q.to.city, STATES[q.to.state]].filter(Boolean).join(", ")}</div>}{q.to.gstin && <div>GSTIN: {q.to.gstin}</div>}{q.to.phone && <div>Ph: {q.to.phone}</div>}</div>
        <table className="mt-3 w-full">
          <thead><tr className="border-b border-black/15 text-left"><th className="py-1.5">#</th><th>Description</th><th className="paper-wide">HSN</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Amount</th></tr></thead>
          <tbody>{q.lines.map((l, i) => { const x = lineText(db, l, q.said?.[i]), rec = l.blockId ? db.blocks.find((b) => b.id === l.blockId) : db.lots.find((y) => y.id === l.lotId), pic = rec?.photos?.[0]; return (
            <tr key={i} className="border-b border-black/10 align-top"><td className="py-2 pr-2">{i + 1}</td><td className="py-2 pr-2"><div className="flex gap-3">{pic && <img src={fileSrc(pic)} alt="" className="h-12 w-16 shrink-0 rounded object-cover" />}<div><div className="font-medium">{x.name}</div><div className="text-black/60">{x.spec}</div></div></div></td><td className="paper-wide py-2">{q.hsn}</td><td className="whitespace-nowrap py-2 text-right">{x.qty}</td><td className="whitespace-nowrap py-2 pl-3 text-right">{rs2(l.rate)}</td><td className="whitespace-nowrap py-2 pl-3 text-right">{rs2(lineValue(l))}</td></tr>); })}</tbody>
        </table>
        <div className="ml-auto mt-3 w-full max-w-xs space-y-1">
          {q.freight > 0 && <div className="flex justify-between"><span>Freight</span><span>{rs2(q.freight)}</span></div>}
          <div className="flex justify-between"><span>Taxable value</span><span>{rs2(t.taxable)}</span></div>
          {t.inter ? <div className="flex justify-between"><span>IGST @ {q.gstRate}%</span><span>{rs2(t.igst)}</span></div> : <><div className="flex justify-between"><span>CGST @ {q.gstRate / 2}%</span><span>{rs2(t.cgst)}</span></div><div className="flex justify-between"><span>SGST @ {q.gstRate / 2}%</span><span>{rs2(t.sgst)}</span></div></>}
          <div className="flex justify-between border-t border-black/20 pt-1 text-base font-bold"><span>Total</span><span>{rs(Math.round(t.total))}</span></div>
        </div>
        <div className="mt-3 italic">{inWords(t.total)}</div>
        {q.notes && <div className="mt-4 whitespace-pre-line">{q.notes}</div>}
        {q.terms.trim() && <div className="mt-4"><div className="font-semibold">Terms</div><div className="whitespace-pre-line text-[12px]">{q.terms}</div></div>}
        <div className="mt-8 flex justify-between text-[12px]"><div>This is a quotation, not a tax invoice.</div><div className="text-right">For {S.company}<div className="mt-8">Authorised signatory</div></div></div>
      </div>
    </Drawer>
  );
}

type Show = "open" | "sent" | "expired" | "billed" | "all";
/** Sales → Quotations. */
export function QuoteList({ ctx, openId, onInvoice }: { ctx: Ctx; openId?: string; onInvoice: (q: Quote) => void }) {
  const quotes = useMemo(() => [...(ctx.db.quotes ?? [])].reverse(), [ctx.db.quotes]), can = ctx.edit("sales") && ctx.money;
  const [f, setF] = useState<Show>(() => (quotes.some((q) => ["draft", "sent"].includes(quoteState(q))) ? "open" : "all")), [form, setForm] = useState<Quote | null | "new">(null), [view, setView] = useState(openId ?? "");
  const is = (q: Quote, k: Show) => { const s = quoteState(q); return k === "all" || (k === "open" ? s === "draft" || s === "sent" : s === k); };
  const rows = quotes.filter((q) => is(q, f)), q = quotes.find((x) => x.id === view), n = (k: Show) => quotes.filter((x) => is(x, k)).length;
  const cols: Col<Quote>[] = [
    { key: "d", label: "Date", render: (x) => <span className="num whitespace-nowrap">{dmy(x.date)}</span>, sort: (x) => x.date },
    { key: "no", label: "Quotation", render: (x) => <span className="whitespace-nowrap font-medium">{x.no}</span>, sort: (x) => x.no },
    { key: "c", label: "For", render: (x) => <div><div>{x.to.company || x.to.name}</div><div className="text-[0.8rem] text-ink-3">{[x.to.city, x.leadId ? "from the marketplace" : ""].filter(Boolean).join(" · ")}</div></div> },
    { key: "i", label: "Stone", render: (x) => <div className="space-y-0.5">{x.lines.slice(0, 3).map((l, i) => { const y = lineText(ctx.root, l, x.said?.[i]); return <div key={i}>{y.name} <span className="text-[0.8rem] text-ink-3">{y.qty}</span></div>; })}{x.lines.length > 3 && <div className="text-[0.8rem] text-ink-3">+{x.lines.length - 3}</div>}</div> },
    { key: "t", label: "Total", align: "right", render: (x) => rs(Math.round(quoteTotals(ctx.root, x).total)), sort: (x) => quoteTotals(ctx.root, x).total },
    { key: "v", label: "Valid till", render: (x) => <span className="num whitespace-nowrap">{dmy(x.till)}</span>, sort: (x) => x.till },
    { key: "s", label: "Status", render: (x) => <QuoteBadge q={x} /> },
  ];
  if (form) return <QuoteForm ctx={ctx} page initial={form === "new" ? null : form} onClose={() => setForm(null)} onSaved={(x) => { setForm(null); setView(x.id); }} />;
  return (
    <div className="mt-4 lg:mt-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Filter label="Show" value={f} onChange={setF} options={[{ key: "open", label: "Open", count: n("open") }, { key: "sent", label: "Sent", count: n("sent") }, { key: "expired", label: "Expired", count: n("expired") }, { key: "billed", label: "Invoiced", count: n("billed") }, { key: "all", label: "All", count: quotes.length }]} />
        {can && <button className="btn btn-primary btn-sm ml-auto" onClick={() => setForm("new")}><Plus size={15} />New quotation</button>}
      </div>
      {!quotes.length ? <Empty title="No quotations yet" action={can ? <button className="btn btn-primary" onClick={() => setForm("new")}><FileText size={15} />Make a quotation</button> : undefined}>Send a buyer a price that stays open for a few days. When they agree, it becomes the invoice with everything filled in.</Empty>
        : <Table rows={rows} cols={cols} card={{ title: "c", side: "t", facts: ["no", "v"], foot: ["s"] }} onRow={(x) => setView(x.id)} search={(x) => `${x.no} ${x.to.name} ${x.to.company ?? ""} ${x.to.city} ${x.to.phone} ${x.lines.map((l, i) => { const y = lineText(ctx.root, l, x.said?.[i]); return `${y.name} ${y.spec}`; }).join(" ")}`} empty="No quotation here." />}
      {q && <QuoteView ctx={ctx} quote={q} onClose={() => setView("")} onEdit={can ? () => { setView(""); setForm(q); } : undefined} onInvoice={can ? () => onInvoice(q) : undefined} />}
    </div>
  );
}
