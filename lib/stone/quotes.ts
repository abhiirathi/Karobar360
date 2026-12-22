// Quotations: a price offered for a few days. A quotation never moves stock. When the buyer agrees it opens as a normal
// invoice with everything filled in, and stock leaves only when that invoice is saved.
import { n0, rsAlways as rs, saleTotals, today, uid } from "./calc";
import { inStock } from "./godowns";
import { firmOf, scope } from "./firms";
import { nextInSeries, parseNo } from "./numbering";
import { addDays, sellableTo } from "./reserve";
import type { WaLang } from "./whatsapp";
import type { Quote, Sale, SaleLine, StoneDB } from "./types";
import type { Lead } from "@/lib/market/types";

export const QUOTE_DAYS = 7;
export const QUOTE_TERMS = "Prices are for the slabs or blocks named here, subject to stock on the day you confirm.\n50% advance to book, balance before loading.\nLoading, freight and unloading are extra unless shown above.";
const r2 = (n: number) => Math.round(n * 100) / 100;
const ten = (v: string) => (v ?? "").replace(/\D/g, "").replace(/^(?:91|0)(\d{10})$/, "$1");

/** Ready-made numbers: QT/26-27/0001, or on from the last quotation when its number was typed by hand. */
export function nextQuoteNo(db: StoneDB, on = today()) {
  const used = (db.quotes ?? []).map((q) => q.no), last = [...(db.quotes ?? [])].reverse().find((q) => parseNo(q.no));
  const y = Number(on.slice(0, 4)) - (Number(on.slice(5, 7)) < 4 ? 1 : 0), fy = `${String(y).slice(2)}-${String(y + 1).slice(2)}`;
  return nextInSeries(last && !/^QT\/\d\d-\d\d\//.test(last.no) ? last.no : `QT/${fy}/0001`, used);
}

export type QuoteState = "draft" | "sent" | "expired" | "billed" | "lost";
export const quoteState = (q: Quote, on = today()): QuoteState => ((q.status === "draft" || q.status === "sent") && q.till < on ? "expired" : q.status);

export const quoteParty = (db: StoneDB, q: Pick<Quote, "customerId" | "to">) => db.parties.find((p) => p.kind === "customer" && (p.id === q.customerId || (ten(q.to.phone).length === 10 && [ten(p.phone), ten(p.whatsapp)].includes(ten(q.to.phone)))));
/** The firm a quotation is from: its name, GSTIN and address go on the paper, and its state decides the GST. */
export const quoteSettings = (db: StoneDB, q: Pick<Quote, "firmId">) => (q.firmId && (db.settings.firms?.length ?? 0) > 1 ? scope(db, q.firmId).settings : db.settings);
const asSale = (q: Quote): Sale => ({ id: q.id, invoiceNo: q.no, date: q.date, customerId: q.customerId ?? "", lines: q.lines, freight: q.freight, vehicleNo: "", ewayBill: "", gstRate: q.gstRate, hsn: q.hsn, paid: false, notes: q.notes });
export const quoteTotals = (db: StoneDB, q: Quote) => { const s = quoteSettings(db, q).state; return saleTotals(asSale(q), s, q.to.state || s); };

/** What stops a quotation from being sent, or "". */
export function quoteMissing(q: Quote) {
  if (!q.to.name.trim()) return "Enter the buyer's name";
  if (!q.lines.length) return "Add a lot or a block";
  if (q.lines.some((l) => !(l.sqft > 0))) return "Enter a quantity on every line";
  if (q.lines.some((l) => !(l.rate > 0))) return "Enter a rate on every line";
  if (q.till < q.date) return "Valid till is before the date";
  return "";
}

/** One line for a lot or block at the price it is offered at: the marketplace price, else the lot's list price. */
export function quoteLine(db: StoneDB, kind: "slab" | "block", id: string, want: { slabIds?: string[]; sqft?: number } = {}, customerId = ""): SaleLine | null {
  if (kind === "block") {
    const b = db.blocks.find((x) => x.id === id);
    if (!b || !inStock(b)) return null;
    const t = b.tonnes || b.billedTonnes || 0, m = b.market;
    return { lotId: "", blockId: b.id, sqft: t, rate: m?.rate ? (m.per === "block" ? (t > 0 ? r2(m.rate / t) : 0) : m.rate) : 0 };
  }
  const l = db.lots.find((x) => x.id === id);
  if (!l) return null;
  const rate = l.market?.rate || l.listRate || 0;
  if (!l.slabs?.length) return l.available > 0 ? { lotId: l.id, sqft: Math.min(want.sqft || l.available, l.available), rate } : null;
  const free = l.slabs.filter((s) => sellableTo(l, s, customerId));
  let ids = want.slabIds ? free.filter((s) => want.slabIds!.includes(s.id)).map((s) => s.id) : [];
  // Only an area was given: whole slabs until it is covered.
  if (!want.slabIds && want.sqft) { let n = 0; for (const s of free) { if (n >= want.sqft) break; ids.push(s.id); n += s.sqft; } }
  if (!want.slabIds && !want.sqft) ids = [];
  return { lotId: l.id, slabIds: ids, sqft: r2(l.slabs.filter((s) => ids.includes(s.id)).reduce((a, s) => a + s.sqft, 0)), rate };
}

export function blankQuote(db: StoneDB): Quote {
  const on = today();
  return { id: uid(), no: nextQuoteNo(db, on), date: on, till: addDays(on, QUOTE_DAYS), to: { name: "", phone: "", city: "", state: db.settings.state }, lines: [], freight: 0, gstRate: 18, hsn: "6802", notes: "", terms: db.settings.quoteTerms ?? QUOTE_TERMS, status: "draft" };
}

/** A quotation from a marketplace enquiry: the buyer, the exact slabs they picked, and the prices. */
export function quoteFromLead(db: StoneDB, l: Lead): Quote {
  const q = blankQuote(db), p = quoteParty(db, { to: { phone: l.phone } as Quote["to"] });
  q.leadId = l.id;
  q.to = { name: l.name, phone: ten(l.phone) || l.phone, city: l.city || p?.city || "", state: p?.state || db.settings.state, ...(l.email ? { email: l.email } : {}), ...(p && p.company !== l.name ? { company: p.company } : {}), ...(p?.gstin ? { gstin: p.gstin } : {}) };
  if (p) q.customerId = p.id;
  q.lines = l.items.map((i) => quoteLine(db, i.kind, i.id, { slabIds: i.slabIds, sqft: i.sqft }, p?.id)).filter((x): x is SaleLine => !!x);
  // Slabs and blocks have different HSN and GST, so one paper carries one kind: what the buyer asked for first.
  const block = !!q.lines[0]?.blockId;
  q.lines = q.lines.filter((x) => !!x.blockId === block);
  if (block) { const b = db.blocks.find((x) => x.id === q.lines[0].blockId); q.hsn = b?.stoneType === "granite" ? "2516" : "2515"; q.gstRate = 5; }
  const first = q.lines[0], rec = first ? (first.blockId ? db.blocks.find((x) => x.id === first.blockId) : db.lots.find((x) => x.id === first.lotId)) : undefined;
  if (rec && (db.settings.firms?.length ?? 0) > 1) q.firmId = firmOf(rec, db.settings);
  return q;
}

/** The invoice a quotation turns into. Slabs that have gone meanwhile are left off, and counted in `gone`. */
export function saleFromQuote(db: StoneDB, q: Quote, invoiceNo: string): { sale: Sale; gone: number } {
  let gone = 0;
  const p = quoteParty(db, q), lines: SaleLine[] = [];
  for (const l of q.lines) {
    if (l.blockId) { const b = db.blocks.find((x) => x.id === l.blockId); if (b && inStock(b)) lines.push({ ...l }); else gone++; continue; }
    const lot = db.lots.find((x) => x.id === l.lotId);
    if (!lot) { gone++; continue; }
    if (!l.slabIds || !lot.slabs?.length) { const sqft = Math.min(l.sqft, lot.available); if (sqft > 0) lines.push({ ...l, sqft }); if (sqft < l.sqft) gone++; continue; }
    const ids = l.slabIds.filter((id) => { const s = lot.slabs!.find((x) => x.id === id); return !!s && sellableTo(lot, s, p?.id ?? ""); });
    gone += l.slabIds.length - ids.length;
    if (ids.length) lines.push({ ...l, slabIds: ids, ...(ids.length < l.slabIds.length ? { sqft: r2(lot.slabs.filter((s) => ids.includes(s.id)).reduce((a, s) => a + s.sqft, 0)), measured: undefined } : {}) });
  }
  return { gone, sale: { ...asSale(q), id: "", invoiceNo, date: today(), customerId: p?.id ?? "", lines, notes: [q.notes, `Quotation ${q.no}`].filter(Boolean).join(" · "), ...(q.firmId ? { firmId: q.firmId } : {}) } };
}

/** What a line is, in words a buyer knows. */
export function lineText(db: StoneDB, l: SaleLine, said?: { name: string; spec: string }) {
  if (l.blockId) { const b = db.blocks.find((x) => x.id === l.blockId); return b ? { name: `${b.variety} block`, spec: `Block ${b.no}`, qty: `${n2t(l.sqft)} t` } : { name: said?.name ?? "Block", spec: said?.spec ?? "", qty: `${n2t(l.sqft)} t` }; }
  const x = db.lots.find((q) => q.id === l.lotId);
  return { name: x?.variety ?? said?.name ?? "Slabs", spec: x ? [`Lot ${x.lotNo}`, x.thicknessMm ? `${x.thicknessMm} mm` : "", x.finish, l.slabIds?.length ? `${l.slabIds.length} slab${l.slabIds.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ") : said?.spec ?? "", qty: `${n2t(l.sqft)} sq ft` };
}
const n2t = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

export function quoteMessage(db: StoneDB, q: Quote, lang: WaLang = "en") {
  const S = quoteSettings(db, q), day = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short" }), total = rs(Math.round(quoteTotals(db, q).total));
  const items = q.lines.slice(0, 5).map((l, i) => { const t = lineText(db, l, q.said?.[i]); return `• ${t.name}, ${t.qty} × ₹${n0(l.rate)}`; });
  if (lang === "hi") return [`नमस्ते ${q.to.name},`, "", `${S.company} की ओर से कोटेशन *${q.no}*:`, ...items, "", `GST सहित कुल: *${total}*`, `${day(q.till)} तक मान्य।`, "", "पक्का करना हो तो यहीं जवाब दें।"].join("\n");
  return [`Hello ${q.to.name},`, "", `Your quotation *${q.no}* from ${S.company}:`, ...items, "", `Total with GST: *${total}*`, `Valid till ${day(q.till)}.`, "", "Reply here to confirm, or to change anything."].join("\n");
}
