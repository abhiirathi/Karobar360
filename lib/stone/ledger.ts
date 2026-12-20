// Ledgers: what each party owes us and what we owe them, from the bills already in Sankhya OS and the payments recorded.
//
// Customers (receivable): sales invoices and job work bills, less receipts.
// Suppliers (payable): block purchases (stone value, royalty, DMFT and GST on the bill), slabs bought, stores bought, less payments.
// Transporters (payable): freight on blocks they carried and on sales they delivered, less payments.
// Job workers (payable): cutting charges on blocks sent out for job work, less payments.
// Vendors (payable): stores bought from them and quarry costs billed by them (diesel, machine hire, wire), less payments.
// Factories (payable): yard rent, loading and other charges typed on the ledger, less payments. No bills come in on their own.
// Invoices marked "received" before ledgers existed count as fully paid on that date, so old balances are not inflated.
//
// Customers keep two sets of dues: bank dues (the billed amounts, as now) and cash dues (on each invoice line with an
// actual rate above the billed rate, (actual − billed) × quantity). Each receipt or entry belongs to one of them.
//
// Bill by bill (Settings → Ledgers, per kind): a receipt or payment names the bill it settles, or is marked an advance.
// Either way, money not set against a bill settles the oldest open bill first (by date); an advance settles only
// bills dated on or after it.

import { cashPart, daysSince, isInternal, purchaseValue, saleTotals } from "./calc";
import { billTotals, jobsOf } from "./jobwork";
import { cuttingCharge } from "./jobout";
import type { Party, PayDoc, Payment, StoneDB, StoneSettings } from "./types";

export type LedgerKind = "customer" | "supplier" | "vendor" | "transporter" | "jobworker" | "factory";
/** A customer's two sets of dues: bank (billed amounts) and cash (the part above the billed rate). Other parties: bank. */
export type Book = "bank" | "cash";
export const bookOf = (x: Pick<Payment, "book">): Book => x.book ?? "bank";
export const BOOK_LABEL: Record<Book, string> = { bank: "Bank dues", cash: "Cash dues" };

/** Settings → Ledgers: is this kind of ledger kept bill by bill? Off unless switched on. */
export const billWise = (s: StoneSettings | undefined, k: LedgerKind) => !!s?.billWise?.[k];

/** One line of a party's statement. `debit` raises what they owe us (or lowers what we owe them); `credit` the reverse. */
export interface Entry {
  date: string;
  doc: string;
  title: string;
  detail?: string;
  bill: number; // ₹ billed (to them for customers, by them for payables)
  paid: number; // ₹ settled
  ref?: PayDoc; // the bill, for allocating a payment
  payId?: string; // the payment, for editing it
  due?: string; // credit period ends
  open?: number; // ₹ of this bill still unpaid
}

export interface Ledger {
  party: Party;
  entries: Entry[]; // oldest first
  billed: number;
  paid: number;
  balance: number; // billed − paid: owed to us (customers) or by us (payables)
  overdue: number;
  lastPay?: string;
}

const r0 = (n: number) => Math.round(n);
/** Freight on the purchase itself. Freight added later, when the block moved between our own firms, is not the supplier's or that transporter's bill. */
const buyFreight = (b: StoneDB["blocks"][number]) => Math.max(0, b.freight - (b.trail ?? []).reduce((a, t) => a + (t.freight || 0), 0));
const addDays = (iso: string, d: number) => { const t = new Date(iso); t.setDate(t.getDate() + d); return t.toISOString().slice(0, 10); };
export const paymentsOf = (db: StoneDB): Payment[] => db.payments ?? [];

/** Every bill against a party, as entries without payments. */
function bills(db: StoneDB, p: Party, kind: LedgerKind, book: Book = "bank"): Entry[] {
  const S = db.settings;
  const out: Entry[] = [];
  const gstOn = (amt: number, rate: number) => amt + (amt * rate) / 100;
  if (kind === "customer" && book === "cash") {
    for (const s of db.sales) {
      if (s.customerId !== p.id || isInternal(s)) continue;
      const c = cashPart(s);
      if (c > 0) out.push({ date: s.date, doc: s.invoiceNo, title: `Cash part · invoice ${s.invoiceNo}`, detail: "Actual rate above the billed rate", bill: c, paid: 0, ref: { kind: "sale", id: s.id }, due: addDays(s.date, p.creditDays || 0) });
    }
    return out;
  }
  if (kind === "customer") {
    for (const s of db.sales) {
      if (s.customerId !== p.id || isInternal(s)) continue;
      out.push({ date: s.date, doc: s.invoiceNo, title: `Invoice ${s.invoiceNo}`, detail: `${s.lines.length} line${s.lines.length > 1 ? "s" : ""}`, bill: r0(saleTotals(s, S.state, p.state || S.state).total), paid: 0, ref: { kind: "sale", id: s.id }, due: addDays(s.date, p.creditDays || 0) });
    }
    for (const o of jobsOf(db)) {
      if (o.customerId !== p.id) continue;
      for (const b of o.bills) out.push({ date: b.date, doc: b.invoiceNo, title: `Job work bill ${b.invoiceNo}`, detail: `Order ${o.no}`, bill: r0(billTotals(b, S.state, p.state || S.state).total), paid: 0, ref: { kind: "jobbill", id: b.id }, due: addDays(b.date, p.creditDays || 0) });
    }
  }
  if (kind === "supplier") {
    const blockGst = db.tallyCfg?.blockGst ?? 5;
    const byBill = new Map<string, typeof db.blocks>();
    for (const b of db.blocks) {
      if (b.supplierId !== p.id || b.source === "own_mine") continue;
      const k = b.purchaseId || b.id;
      byBill.set(k, [...(byBill.get(k) ?? []), b]);
    }
    for (const [k, bs] of byBill) {
      const f = bs[0];
      const imp = f.source === "import";
      const amt = imp ? f.imp?.cif ?? bs.reduce((a, b) => a + b.importCost, 0) : gstOn(bs.reduce((a, b) => a + purchaseValue(b) + b.royalty + b.dmft, 0), blockGst) + (f.transporterId ? 0 : bs.reduce((a, b) => a + (b.freightIncl ? 0 : buyFreight(b)), 0));
      out.push({ date: f.date, doc: f.invoiceNo || f.no, title: `${imp ? "Import bill" : "Block bill"} ${f.invoiceNo || ""}`.trim(), detail: `${bs.length} block${bs.length > 1 ? "s" : ""}: ${bs.map((b) => b.no).join(", ")}`, bill: r0(amt), paid: 0, ref: { kind: "purchase", id: k }, due: addDays(f.date, p.creditDays || 0) });
    }
    for (const l of db.lots) {
      if (l.supplierId !== p.id || l.source !== "purchase") continue;
      out.push({ date: l.createdAt, doc: l.invoiceNo || l.lotNo, title: `Slab bill ${l.invoiceNo || ""}`.trim(), detail: `Lot ${l.lotNo} · ${l.variety}`, bill: r0(gstOn(l.buyValue ?? 0, l.gstRate ?? 18)), paid: 0, ref: { kind: "slabbuy", id: l.id }, due: addDays(l.createdAt, p.creditDays || 0) });
    }
  }
  if (kind === "supplier" || kind === "vendor") {
    for (const m of db.stores?.moves ?? []) {
      if (m.kind !== "in" || m.supplierId !== p.id) continue;
      const item = db.stores?.items.find((x) => x.id === m.itemId);
      out.push({ date: m.date, doc: m.billNo || item?.name || "Stores", title: `Stores bill ${m.billNo || ""}`.trim(), detail: `${item?.name ?? "Item"} · ${m.qty} ${item?.unit ?? ""}`, bill: r0(gstOn(m.qty * m.rate, m.gstRate ?? 18)), paid: 0, ref: { kind: "stores", id: m.id }, due: addDays(m.date, p.creditDays || 0) });
    }
  }
  if (kind === "vendor") {
    for (const c of db.mineCosts) {
      if (c.vendorId !== p.id || !c.amount) continue;
      out.push({ date: c.date, doc: c.billNo || c.cat, title: `Quarry bill ${c.billNo || ""}`.trim(), detail: [c.machine, c.mine, c.note].filter(Boolean).join(" · "), bill: r0(c.amount), paid: 0, ref: { kind: "minecost", id: c.id }, due: addDays(c.date, p.creditDays || 0) });
    }
  }
  if (kind === "transporter") {
    const trips = new Map<string, typeof db.blocks>();
    for (const b of db.blocks) {
      if (b.transporterId !== p.id || !buyFreight(b) || b.freightIncl) continue;
      const k = `${b.purchaseId || b.id}|${b.vehicleNo}`;
      trips.set(k, [...(trips.get(k) ?? []), b]);
    }
    for (const [k, bs] of trips) out.push({ date: bs[0].receivedOn || bs[0].date, doc: bs[0].vehicleNo || bs[0].no, title: `Freight · ${bs[0].vehicleNo || "vehicle"}`, detail: `Blocks ${bs.map((b) => b.no).join(", ")}`, bill: r0(bs.reduce((a, b) => a + buyFreight(b), 0)), paid: 0, ref: { kind: "freight", id: k }, due: addDays(bs[0].receivedOn || bs[0].date, p.creditDays || 0) });
    for (const s of db.sales) {
      if (s.transporterId !== p.id || !s.freight || s.freightBy === "customer") continue;
      out.push({ date: s.date, doc: s.invoiceNo, title: `Freight · invoice ${s.invoiceNo}`, detail: s.vehicleNo, bill: r0(s.freight), paid: 0, ref: { kind: "freight", id: `sale:${s.id}` }, due: addDays(s.date, p.creditDays || 0) });
    }
  }
  if (kind === "jobworker") {
    for (const b of db.blocks) {
      if (!b.jw || b.jw.workerId !== p.id) continue;
      const c = cuttingCharge(b);
      if (!c) continue;
      out.push({ date: b.jw.closedOn || b.jw.sentOn, doc: b.no, title: `Cutting · block ${b.no}`, detail: b.jw.closedOn ? "All slabs back" : "Slabs still coming", bill: r0(c), paid: 0, ref: { kind: "jobout", id: b.id }, due: addDays(b.jw.closedOn || b.jw.sentOn, p.creditDays || 0) });
    }
  }
  return out;
}

const sameDoc = (a?: PayDoc, b?: PayDoc) => !!a && !!b && a.kind === b.kind && a.id === b.id;

/** A party's full statement: bills, payments set against them, running balance. */
export function ledgerOf(db: StoneDB, p: Party, kind: LedgerKind, book: Book = "bank"): Ledger {
  const dir = kind === "customer" ? "in" : "out";
  if (kind !== "customer") book = "bank";
  const mine = paymentsOf(db).filter((x) => x.partyId === p.id && x.dir === dir && bookOf(x) === book);
  // Hand-typed opening balances and bills sit with the bills; payments and credit notes settle them.
  const typed: Entry[] = mine.filter(isCharge).map((x) => ({ date: x.date, doc: x.ref || ENTRY_LABEL[x.entry!][kind === "customer" ? 0 : 1], title: `${ENTRY_LABEL[x.entry!][kind === "customer" ? 0 : 1]}${x.title ? ` · ${x.title}` : ""}`, detail: [x.by, x.note].filter(Boolean).join(" · "), bill: x.amount, paid: 0, ref: { kind: "manual", id: x.id }, due: x.entry === "opening" ? x.date : addDays(x.date, p.creditDays || 0), payId: x.id }));
  const bs = [...bills(db, p, kind, book), ...typed].sort((a, b) => a.date.localeCompare(b.date));
  const pays = mine.filter((x) => !isCharge(x)).sort((a, b) => a.date.localeCompare(b.date));
  // Payments named against a bill settle it first; the rest go to the oldest open bills.
  // An advance (bill by bill) waits for bills dated on or after it; earlier bills stay open until paid.
  const left = new Map(bs.map((b, i) => [i, b.bill]));
  for (const x of pays) {
    let amt = x.amount;
    const i = bs.findIndex((b) => sameDoc(b.ref, x.doc));
    if (i >= 0) { const take = Math.min(amt, left.get(i)!); left.set(i, left.get(i)! - take); amt -= take; }
    for (let j = 0; j < bs.length && amt > 0; j++) { if (x.advance && bs[j].date < x.date) continue; const take = Math.min(amt, left.get(j)!); left.set(j, left.get(j)! - take); amt -= take; }
  }
  // Invoices ticked "received" before payments were recorded count as paid then (the billed amount only).
  const legacy: Entry[] = [];
  if (kind === "customer" && book === "bank") {
    bs.forEach((b, i) => {
      const s = b.ref?.kind === "sale" ? db.sales.find((x) => x.id === b.ref!.id) : undefined;
      const jb = b.ref?.kind === "jobbill" ? jobsOf(db).flatMap((o) => o.bills).find((x) => x.id === b.ref!.id) : undefined;
      const paidFlag = s?.paid ? s.paidOn || s.date : jb?.paid ? jb.paidOn || jb.date : "";
      const rest = left.get(i)!;
      if (paidFlag && rest > 0) { legacy.push({ date: paidFlag, doc: b.doc, title: `Marked received · ${b.doc}`, bill: 0, paid: rest }); left.set(i, 0); }
    });
  }
  bs.forEach((b, i) => { b.open = Math.max(0, left.get(i)!); });
  const entries: Entry[] = [
    ...bs,
    ...legacy,
    ...pays.map((x) => ({ date: x.date, doc: x.ref || x.mode.toUpperCase(), title: x.entry === "credit" ? `${ENTRY_LABEL.credit[kind === "customer" ? 0 : 1]}${x.title ? ` · ${x.title}` : ""}` : `${kind === "customer" ? "Received" : "Paid"} · ${MODE_LABEL[x.mode]}`, detail: [x.doc ? `against ${bs.find((b) => sameDoc(b.ref, x.doc))?.doc ?? "a bill"}` : x.advance ? "advance" : "on account", x.by, x.note].filter(Boolean).join(" · "), bill: 0, paid: x.amount, payId: x.id })),
  ].sort((a, b) => a.date.localeCompare(b.date) || b.bill - a.bill);
  const billed = bs.reduce((a, b) => a + b.bill, 0);
  const paid = entries.reduce((a, e) => a + e.paid, 0);
  const overdue = bs.reduce((a, b, i) => a + (b.due && daysSince(b.due) > 0 ? Math.max(0, left.get(i)!) : 0), 0);
  return { party: p, entries, billed, paid, balance: billed - paid, overdue, lastPay: pays.filter(isMoney).pop()?.date };
}

/** Bills still open, oldest first, for the "against bill" picker. */
export const openBills = (db: StoneDB, p: Party, kind: LedgerKind, book: Book = "bank") => ledgerOf(db, p, kind, book).entries.filter((e) => e.ref && (e.open ?? 0) > 0);

/** Entries typed by hand. Labels for [customers, suppliers and others]. */
export const ENTRY_LABEL: Record<NonNullable<Payment["entry"]>, [string, string]> = {
  payment: ["Receipt", "Payment"],
  opening: ["Opening balance", "Opening balance"],
  bill: ["Bill / charge", "Bill / charge"],
  credit: ["Credit note / discount", "Debit note / discount"],
};
/** Money that actually moved (a receipt or payment), as opposed to a typed bill or note. */
export const isMoney = (x: Payment) => !x.entry || x.entry === "payment";
/** Raises what is owed (to us for customers, by us for the rest). */
export const isCharge = (x: Payment) => x.entry === "opening" || x.entry === "bill";

export const MODE_LABEL: Record<Payment["mode"], string> = { cash: "Cash", bank: "Bank transfer", upi: "UPI", cheque: "Cheque", other: "Other" };

export const KIND_OF: Record<LedgerKind, Party["kind"]> = { customer: "customer", supplier: "supplier", vendor: "vendor", transporter: "transporter", jobworker: "jobworker", factory: "factory" };
/** The ledger a master record keeps, if any (quality, godown and mine keep none). */
export const ledgerKindOf = (k: Party["kind"]): LedgerKind | null => (k === "customer" || k === "supplier" || k === "vendor" || k === "transporter" || k === "jobworker" || k === "factory" ? k : null);

/** Ledgers for every party of a kind, with balances. Parties with nothing on them are left out. */
export function ledgers(db: StoneDB, kind: LedgerKind, book: Book = "bank"): Ledger[] {
  return db.parties.filter((p) => p.kind === KIND_OF[kind] && !p.ownFirm).map((p) => ledgerOf(db, p, kind, book)).filter((l) => l.billed || l.paid);
}

/** After a receipt, mark invoices that are now fully paid as received. */
export function syncPaid(db: StoneDB, partyId: string) {
  const p = db.parties.find((x) => x.id === partyId);
  if (!p || p.kind !== "customer") return;
  const S = db.settings;
  const pays = paymentsOf(db).filter((x) => x.partyId === p.id && x.dir === "in" && bookOf(x) === "bank");
  const total = (k: PayDoc["kind"], id: string) => pays.filter((x) => x.doc?.kind === k && x.doc.id === id).reduce((a, x) => a + x.amount, 0);
  for (const s of db.sales) {
    if (s.customerId !== p.id || s.paid) continue;
    const t = saleTotals(s, S.state, p.state || S.state).total;
    if (total("sale", s.id) >= Math.round(t)) { s.paid = true; s.paidOn = pays.filter((x) => x.doc?.id === s.id).map((x) => x.date).sort().pop() ?? s.date; }
  }
  for (const o of jobsOf(db)) {
    if (o.customerId !== p.id) continue;
    for (const b of o.bills) {
      if (b.paid) continue;
      const t = billTotals(b, S.state, p.state || S.state).total;
      if (total("jobbill", b.id) >= t) { b.paid = true; b.paidOn = pays.filter((x) => x.doc?.id === b.id).map((x) => x.date).sort().pop() ?? b.date; }
    }
  }
}

/**
 * Removes ledger entries typed in Accounts (receipts, payments, opening balances, bills, notes). An invoice or job
 * work bill that a removed receipt had marked fully received is opened again, so its dues come back.
 */
export function deletePayments(db: StoneDB, ids: string[]) {
  const gone = paymentsOf(db).filter((x) => ids.includes(x.id));
  if (!gone.length) return;
  db.payments = paymentsOf(db).filter((x) => !ids.includes(x.id));
  const S = db.settings;
  for (const x of gone) {
    if (!x.doc || x.dir !== "in" || bookOf(x) !== "bank") continue;
    const p = db.parties.find((y) => y.id === x.partyId);
    const left = paymentsOf(db).filter((y) => y.dir === "in" && bookOf(y) === "bank" && y.doc?.kind === x.doc!.kind && y.doc.id === x.doc!.id).reduce((a, y) => a + y.amount, 0);
    if (x.doc.kind === "sale") {
      const s = db.sales.find((y) => y.id === x.doc!.id);
      if (s?.paid && left < Math.round(saleTotals(s, S.state, p?.state || S.state).total)) { s.paid = false; delete s.paidOn; }
    } else if (x.doc.kind === "jobbill") {
      const b = jobsOf(db).flatMap((o) => o.bills).find((y) => y.id === x.doc!.id);
      if (b?.paid && left < billTotals(b, S.state, p?.state || S.state).total) { b.paid = false; delete b.paidOn; }
    }
  }
  for (const pid of new Set(gone.map((x) => x.partyId))) syncPaid(db, pid);
}

/** Received so far against one invoice. */
export const receivedOn = (db: StoneDB, saleId: string) => paymentsOf(db).filter((x) => x.doc?.kind === "sale" && x.doc.id === saleId && bookOf(x) === "bank").reduce((a, x) => a + x.amount, 0);

/**
 * What parties owe, worked out one party at a time: max(0, billed − paid) each. One customer's advance never
 * lowers another customer's dues; advances are listed on their own. Every screen uses this, so the totals agree.
 */
export function owed(db: StoneDB, kind: LedgerKind = "customer") {
  const ls = ledgers(db, kind);
  const due = ls.reduce((a, l) => a + Math.max(0, l.balance), 0);
  const advances = ls.reduce((a, l) => a + Math.max(0, -l.balance), 0);
  return { due: due < 1 ? 0 : due, advances, parties: ls.filter((l) => l.balance >= 1).length, overdue: ls.reduce((a, l) => a + l.overdue, 0), ledgers: ls };
}

/**
 * Still unpaid on each sales invoice, after receipts against it and the customer's other receipts and advances,
 * which settle the oldest open bills first (FIFO). An invoice covered by an advance shows as received.
 */
export function saleOpen(db: StoneDB): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of ledgers(db, "customer")) for (const e of l.entries) if (e.ref?.kind === "sale") m.set(e.ref.id, e.open ?? 0);
  return m;
}
