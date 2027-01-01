"use client";
import { EmailUpdates } from "./Reminders";
import { Key } from "./Shortcuts";
import { RemindWhatsApp } from "./WhatsApp";
import { useMemo, useState } from "react";
import { HandCoins, Plus, Printer, Trash2, X } from "lucide-react";
import { downloadCsv, downloadXlsx, type Sheet } from "@/lib/stone/sheetExport";
import { daysSince, dmy, lakh, nt, rs, today, uid } from "@/lib/stone/calc";
import { blocksAt } from "@/lib/stone/factories";
import { jobsOf } from "@/lib/stone/jobwork";
import { BOOK_LABEL, ENTRY_LABEL, KIND_OF, MODE_LABEL, billWise, bookOf, deletePayments, isCharge, isMoney, ledgerOf, ledgers, openBills, paymentsOf, syncPaid, type Book, type Ledger, type LedgerKind } from "@/lib/stone/ledger";
import type { LedgerEntry, Party, PayDoc, PayMode, Payment } from "@/lib/stone/types";
import { ledgersSet } from "@/lib/stone/perm";
import type { Ctx } from "./StoneApp";
import ExportMenu from "./ExportMenu";
import { Badge, Drawer, F, Grid, Note, NumIn, Pick, Sel, Seg, Stat, Table, TextIn, type Col, Filter, DelButton, AskDelete, usePhone } from "./ui";

export type LedgerTab = "customer" | "supplier" | "vendor" | "transporter" | "factory" | "jobwork";

export const TITLE: Record<LedgerKind, { who: string; owes: string; pay: string; bal: string }> = {
  customer: { who: "Customer", owes: "Owes you", pay: "Record receipt", bal: "Receivable" },
  supplier: { who: "Supplier", owes: "You owe", pay: "Record payment", bal: "Payable" },
  vendor: { who: "Vendor", owes: "You owe", pay: "Record payment", bal: "Payable" },
  transporter: { who: "Transporter", owes: "You owe", pay: "Record payment", bal: "Payable" },
  factory: { who: "Factory", owes: "You owe", pay: "Record payment", bal: "Payable" },
  jobworker: { who: "Job worker", owes: "You owe", pay: "Record payment", bal: "Payable" },
};

/** Who may record money for a kind of party. Money paid out needs cost rights too. */
export const canPay = (ctx: Ctx, k: LedgerKind) => ledgersSet(ctx.perms)
  ? ctx.money && ctx.edit("ledgers") && (k === "customer" || ctx.costs)
  // People saved before Ledgers was an access of its own: by the sections the entries come from.
  : ctx.costs && (k === "customer" ? ctx.edit("sales") || ctx.edit("jobwork") : k === "jobworker" ? ctx.edit("blocks") || ctx.edit("jobwork") : k === "vendor" ? ctx.edit("blocks") || ctx.edit("stores") || ctx.edit("quarry") : ctx.edit("blocks"));

/** How a typed entry is named in the delete question: "the receipt of ₹50,000 on 12/12/26". */
const entryName = (x: Payment, kind: LedgerKind) => `the ${(isMoney(x) ? (kind === "customer" ? "receipt" : "payment") : ENTRY_LABEL[x.entry!][kind === "customer" ? 0 : 1]).toLowerCase()} of ${rs(x.amount)} on ${dmy(x.date)}`;

/** Everything typed in Accounts for one party: receipts or payments, opening balances, bills and notes. */
const typedFor = (db: Ctx["db"], partyId: string, kind: LedgerKind, book?: Book) => paymentsOf(db).filter((x) => x.partyId === partyId && x.dir === (kind === "customer" ? "in" : "out") && (book === undefined || kind !== "customer" || bookOf(x) === book));

/** The delete × on a party's row: removes what was typed in Accounts for it; invoices and bills stay where they were made. */
function partyDelete<T extends { id: string }>(ctx: Ctx, kind: LedgerKind, party: (r: T) => Party, book?: Book) {
  const made = kind === "customer" ? "invoices" : "bills";
  return {
    name: (r: T) => { const p = party(r), n = typedFor(ctx.db, p.id, kind, book).length, made0 = ledgerOf(ctx.db, p, kind, book ?? "bank").entries.some((e) => !e.payId && e.bill); return `${n === 1 ? "the 1 entry" : `all ${n} entries`} recorded for ${p.company || p.name}${made0 ? ` (its ${made} stay)` : ""}`; },
    why: (r: T) => typedFor(ctx.db, party(r).id, kind, book).length ? null : kind === "factory" ? "Nothing is entered on this ledger yet. To remove the factory itself, go to Masters → Factories." : `Nothing on this ledger was typed here: its ${made} come from ${kind === "customer" ? "Sales and Job work" : "Purchases, Stores and Job work"}. Delete them there.`,
    onYes: (r: T) => { const p = party(r), ids = typedFor(ctx.db, p.id, kind, book).map((x) => x.id); ctx.update((d) => { deletePayments(d, ids); }); ctx.say(`${ids.length} ${ids.length === 1 ? "entry" : "entries"} deleted for ${p.company || p.name}`, "good"); },
  };
}

/** The × beside an entry in a statement, with the same Yes / No question. */
function EntryDelete({ ctx, pay, kind }: { ctx: Ctx; pay: Payment; kind: LedgerKind }) {
  const [ask, setAsk] = useState(false);
  return (
    <>
      <button type="button" aria-label={`Delete ${entryName(pay, kind)}`} title="Delete" className="ml-1 inline-flex rounded-full p-1 align-middle text-black/45 transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:bg-red-50 focus-visible:text-red-700" onClick={() => setAsk(true)}><X size={13} /></button>
      {ask && <AskDelete name={entryName(pay, kind)} why={null} onYes={() => { setAsk(false); ctx.update((d) => { deletePayments(d, [pay.id]); }); ctx.say("Entry deleted", "good"); }} onNo={() => setAsk(false)} />}
    </>
  );
}

/** Ledgers: receivables from customers, payables to suppliers, transporters and job workers. */
export default function Ledgers({ ctx, tab }: { ctx: Ctx; tab: LedgerTab }) {
  const { db } = ctx;
  const [open, setOpen] = useState<{ p: Party; k: LedgerKind } | null>(null);
  const phone = usePhone();
  const [pay, setPay] = useState<{ p: Party | null; k: LedgerKind; x?: Payment; entry?: LedgerEntry; bk?: Book } | null>(() => (ctx.sub === `${tab}:new` && (tab === "customer" || tab === "supplier") && canPay(ctx, tab) ? { p: null, k: tab, entry: "payment" } : null));
  const [side, setSide] = useState<"out" | "in">("out");
  const kind: LedgerKind = tab === "jobwork" ? (side === "out" ? "jobworker" : "customer") : tab;
  // Customers: two pages, bank dues (billed amounts) and cash dues (actual rate above the billed rate).
  const [bookRaw, setBook] = useState<Book | "both">("bank");
  const both = tab === "customer" && bookRaw === "both";
  const book: Book = tab === "customer" && bookRaw !== "both" ? bookRaw : "bank";
  const all = useMemo(() => {
    const ls = ledgers(db, kind, book);
    if (tab !== "jobwork" || kind !== "customer") return ls;
    const jwCust = new Set(jobsOf(db).map((o) => o.customerId));
    return ls.filter((l) => jwCust.has(l.party.id));
  }, [db, kind, tab, book]);
  // "All" also lists parties with nothing on them yet, so an opening balance or old bill can be added.
  const everyone = useMemo(() => {
    if (tab === "jobwork" && kind === "customer") return all;
    const have = new Set(all.map((l) => l.party.id));
    return [...all, ...db.parties.filter((p) => p.kind === KIND_OF[kind] && !p.ownFirm && !have.has(p.id)).map((p) => ledgerOf(db, p, kind, book))];
  }, [all, db, kind, tab, book]);
  const T = TITLE[kind];
  // No bill reaches a factory's ledger on its own, so every factory is listed, ready for its first entry.
  const [show, setShow] = useState<"open" | "all">(tab === "factory" ? "all" : "open");
  const rows = (show === "open" ? all.filter((l) => Math.abs(l.balance) >= 1) : everyone).sort((a, b) => b.balance - a.balance);
  // Per party: one customer's advance does not lower another's dues.
  const bal = all.reduce((a, l) => a + Math.max(0, l.balance), 0);
  const over = all.reduce((a, l) => a + l.overdue, 0);
  const dir = kind === "customer" ? "in" : "out";
  const ids = new Set(all.map((l) => l.party.id));
  const recent = paymentsOf(db).filter((x) => isMoney(x) && x.dir === dir && ids.has(x.partyId) && bookOf(x) === book && daysSince(x.date) <= 30);
  const cash = recent.filter((x) => x.mode === "cash").reduce((a, x) => a + x.amount, 0);
  const can = canPay(ctx, kind);

  const cols: Col<Ledger & { id: string }>[] = [
    { key: "p", label: T.who, render: (l) => <div><div className="font-medium">{l.party.company || l.party.name}</div><div className="text-[0.8rem] text-ink-3">{[l.party.city, l.party.phone].filter(Boolean).join(" · ")}</div></div>, sort: (l) => l.party.company },
    { key: "b", label: kind === "customer" ? "Billed" : "Bills", align: "right", render: (l) => rs(l.billed), sort: (l) => l.billed },
    { key: "pd", label: kind === "customer" ? "Received" : "Paid", align: "right", render: (l) => rs(l.paid), sort: (l) => l.paid },
    { key: "bal", label: T.owes, align: "right", render: (l) => <span className={`font-semibold ${l.balance < 0 ? "text-accent" : ""}`}>{l.balance < 0 ? `${rs(-l.balance)} advance` : rs(l.balance)}</span>, sort: (l) => l.balance },
    { key: "o", label: "Past due", align: "right", render: (l) => (l.overdue >= 1 ? <span className="text-neg">{rs(l.overdue)}</span> : <span className="text-ink-3">—</span>), sort: (l) => l.overdue },
    { key: "lp", label: kind === "customer" ? "Last receipt" : "Last payment", render: (l) => (l.lastPay ? <span className="num whitespace-nowrap">{dmy(l.lastPay)}</span> : <span className="text-ink-3">—</span>), sort: (l) => l.lastPay ?? "" },
    ...(can ? [{ key: "a", label: "", render: (l: Ledger) => <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>{kind === "customer" && l.balance >= 1 && <RemindWhatsApp ctx={ctx} party={l.party} small />}<button className="btn btn-quiet btn-sm" onClick={() => setPay({ p: l.party, k: kind, entry: "payment" })}><HandCoins size={13} />{kind === "customer" ? "Receipt" : "Pay"}</button></div> }] : []),
  ];

  return (
    <div>
      <div className="stats grid grid-cols-2 lg:grid-cols-4 lg:gap-3">
        <Stat label={kind === "customer" ? (tab === "customer" ? `${BOOK_LABEL[book]} to collect` : "To collect") : "To pay"} value={lakh(bal < 1 ? 0 : bal)} sub={`${all.filter((l) => l.balance >= 1).length} ${kind === "customer" ? "customers" : "parties"} with a balance`} />
        <Stat label="Past credit days" value={lakh(over)} sub={over ? `${all.filter((l) => l.overdue >= 1).length} parties` : "Nothing overdue"} tone={over ? "neg" : "good"} />
        <Stat label={kind === "customer" ? "Received, last 30 days" : "Paid, last 30 days"} value={lakh(recent.reduce((a, x) => a + x.amount, 0))} sub={book === "cash" ? `${recent.length} entries` : `${recent.length} entries · cash ${lakh(cash)}`} />
        <Stat label="Advances" value={lakh(all.reduce((a, l) => a + (l.balance < 0 ? -l.balance : 0), 0))} sub={kind === "customer" ? "Received ahead of bills" : "Paid ahead of bills"} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 lg:mt-8 lg:gap-3">
        {tab === "customer" && <Seg tour="tabs" value={bookRaw} onChange={setBook} tabs={[{ key: "bank", label: BOOK_LABEL.bank }, { key: "cash", label: BOOK_LABEL.cash }, { key: "both", label: "Bank + cash" }]} />}
        {tab === "jobwork" && <Seg value={side} onChange={setSide} tabs={[{ key: "out", label: "Job workers you owe" }, { key: "in", label: "Job work customers who owe you" }]} />}
        <Filter label="Show" value={show} onChange={setShow} options={[{ key: "open", label: "Dues", count: all.filter((l) => Math.abs(l.balance) >= 1).length }, { key: "all", label: "Everyone", count: everyone.length }]} />
        <div className="ml-auto flex flex-wrap gap-2">
          {!phone && tab === "customer" && <EmailUpdates ctx={ctx} label="Dues reminders" />}
          {!phone && <ExportMenu label="Export to Excel" items={[
            { label: "Excel: balances and every entry", run: () => downloadXlsx(fileName(ctx, kind, book), [balancesSheet(rows, kind), entriesSheet(ctx, rows, kind)]) },
            { label: "CSV: balances", run: () => downloadCsv(`${fileName(ctx, kind, book)}-balances`, balancesSheet(rows, kind)) },
            { label: "CSV: every entry", run: () => downloadCsv(`${fileName(ctx, kind, book)}-entries`, entriesSheet(ctx, rows, kind)) },
          ]} />}
          {can && <button className="btn btn-quiet btn-sm max-lg:hidden" onClick={() => setPay({ p: null, k: kind, entry: "bill" })}><Plus size={14} />Other entry</button>}
          {can && <button data-tour="add" className="btn btn-primary btn-sm" onClick={() => setPay({ p: null, k: kind, entry: "payment" })}><HandCoins size={14} />{T.pay}{kind === "customer" && tab === "customer" ? <Key k="Alt+R" /> : kind === "supplier" ? <Key k="Alt+Y" /> : null}</button>}
        </div>
      </div>

      {both ? <div className="mt-4"><CombinedList ctx={ctx} show={show} onOpen={(p) => setOpen({ p, k: "customer" })} /></div> : <div className="mt-4">
        <Table card={{ title: "p", side: "bal", facts: ["o", "lp"], foot: "a" }} rows={rows.map((l) => ({ ...l, id: l.party.id }))} cols={cols} onRow={(l) => setOpen({ p: l.party, k: kind })} search={(l) => `${l.party.company} ${l.party.name} ${l.party.city} ${l.party.phone}`}
          del={ctx.admin && can ? partyDelete<Ledger & { id: string }>(ctx, kind, (l) => l.party, book) : undefined}
          empty={book === "cash" ? "No cash dues. Type the actual rate on an invoice line, above the billed rate, and the difference shows up here." : kind === "customer" ? "No customer has a bill yet. Sales invoices and job work bills show up here." : kind === "supplier" ? "No supplier bills yet. Block purchases, slabs bought and stores bought show up here." : kind === "vendor" ? "No vendor bills yet. Stores bought and quarry costs with a vendor picked show up here." : kind === "factory" ? "No factory yet. Add one under Masters → Factories, or from a block." : kind === "transporter" ? "No freight yet. Pick the transporter on a purchase or sale and the freight shows up here." : "No job work charges yet. Blocks sent out for job work show up here."} />
        <p className="mt-2 text-[0.8rem] text-ink-3 max-lg:hidden">Click a {T.who.toLowerCase()} for the full statement. {book === "cash" ? "Cash dues = (actual rate − billed rate) × quantity on each invoice line; receipts and entries made here settle only cash dues. " : tab === "customer" ? "Bank dues are the billed amounts; cash dues are on their own page. " : ""}{kind === "customer" ? (book === "bank" ? "Invoices ticked “received” before ledgers count as paid on that date. " : "") : kind === "factory" ? "Add yard rent, loading and other charges with Other entry, and payments with Record payment. " : "Bills come from your purchases. "}{billWise(db.settings, kind) ? "Kept bill by bill: each entry names its bill or is an advance; the rest settles the oldest bill first." : "Money recorded here settles the oldest bill first. To set it against named bills, switch on bill by bill in Settings → Ledgers."}</p>
      </div>}

      {open && both && <CombinedStatement ctx={ctx} party={db.parties.find((p) => p.id === open.p.id) ?? open.p} onClose={() => setOpen(null)} onPay={(x, entry, bk) => setPay({ p: open.p, k: "customer", x, entry, bk })} />}
      {open && !both && <Statement ctx={ctx} party={db.parties.find((p) => p.id === open.p.id) ?? open.p} kind={open.k} book={book} onClose={() => setOpen(null)} onPay={(x, entry) => setPay({ p: open.p, k: open.k, x, entry })} />}
      {pay && <PaymentForm ctx={ctx} party={pay.p} kind={pay.k} initial={pay.x} entry={pay.entry} book={pay.bk ?? book} onClose={() => setPay(null)} />}
    </div>
  );
}

/** Customers with bank and cash dues side by side. */
function CombinedList({ ctx, show, onOpen }: { ctx: Ctx; show: "open" | "all"; onOpen: (p: Party) => void }) {
  const { db } = ctx;
  const rows = useMemo(() => db.parties.filter((p) => p.kind === "customer" && !p.ownFirm).map((p) => {
    const b = ledgerOf(db, p, "customer", "bank"), c = ledgerOf(db, p, "customer", "cash");
    return { id: p.id, p, bank: b.balance, cash: c.balance, total: b.balance + c.balance, overdue: b.overdue + c.overdue, any: !!(b.billed || b.paid || c.billed || c.paid) };
  }).filter((r) => (show === "open" ? Math.abs(r.bank) >= 1 || Math.abs(r.cash) >= 1 : true)).sort((a, b) => b.total - a.total), [db, show]);
  const amt = (n: number) => <span className={n < 0 ? "text-accent" : ""}>{n < 0 ? `${rs(-n)} advance` : rs(n)}</span>;
  const cols: Col<(typeof rows)[number]>[] = [
    { key: "p", label: "Customer", render: (r) => <div><div className="font-medium">{r.p.company || r.p.name}</div><div className="text-[0.8rem] text-ink-3">{[r.p.city, r.p.phone].filter(Boolean).join(" · ")}</div></div>, sort: (r) => r.p.company },
    { key: "b", label: "Bank dues", align: "right", render: (r) => amt(r.bank), sort: (r) => r.bank },
    { key: "c", label: "Cash dues", align: "right", render: (r) => amt(r.cash), sort: (r) => r.cash },
    { key: "t", label: "Total dues", align: "right", render: (r) => <span className="font-semibold">{amt(r.total)}</span>, sort: (r) => r.total },
    { key: "o", label: "Past due", align: "right", render: (r) => (r.overdue >= 1 ? <span className="text-neg">{rs(r.overdue)}</span> : <span className="text-ink-3">—</span>), sort: (r) => r.overdue },
    { key: "w", label: "", render: (r) => (r.total >= 1 ? <div className="flex justify-end"><RemindWhatsApp ctx={ctx} party={r.p} small /></div> : null) },
  ];
  const sum = (k: "bank" | "cash" | "total") => rows.reduce((a, r) => a + Math.max(0, r[k]), 0);
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-2"><span>Bank dues <b className="num">{lakh(sum("bank"))}</b></span><span>Cash dues <b className="num">{lakh(sum("cash"))}</b></span><span>Total <b className="num">{lakh(sum("total"))}</b></span></div>
      <Table card={{ title: "p", side: "t", facts: ["b", "c", "o"], foot: "w" }} rows={rows} cols={cols} onRow={(r) => onOpen(r.p)} search={(r) => `${r.p.company} ${r.p.name} ${r.p.city} ${r.p.phone}`} del={ctx.admin && canPay(ctx, "customer") ? partyDelete<(typeof rows)[number]>(ctx, "customer", (r) => r.p) : undefined} empty="No customer has dues yet." />
      <p className="mt-2 text-[0.8rem] text-ink-3">Click a customer for one statement with bank and cash entries together.</p>
    </>
  );
}

/** One customer's bank and cash entries in date order, with a running balance of each and in total. Printable. */
function CombinedStatement({ ctx, party, onClose, onPay }: { ctx: Ctx; party: Party; onClose: () => void; onPay: (x?: Payment, entry?: LedgerEntry, book?: Book) => void }) {
  const B = ledgerOf(ctx.db, party, "customer", "bank"), C = ledgerOf(ctx.db, party, "customer", "cash");
  const rows = [...B.entries.map((e) => ({ e, bk: "bank" as Book })), ...C.entries.map((e) => ({ e, bk: "cash" as Book }))].sort((a, b) => a.e.date.localeCompare(b.e.date));
  const can = canPay(ctx, "customer");
  const S = ctx.db.settings;
  let rb = 0, rc = 0;
  return (
    <Drawer open wide title={party.company || party.name} sub={`Bank ${rs(B.balance)} · Cash ${rs(C.balance)} · Total ${rs(B.balance + C.balance)}`} onClose={onClose}
      footer={<>{can && <button className="btn btn-primary" onClick={() => onPay(undefined, "payment", "bank")}><Plus size={15} />Bank receipt</button>}{can && <button className="btn btn-quiet" onClick={() => onPay(undefined, "payment", "cash")}><Plus size={15} />Cash receipt</button>}<button className="btn btn-quiet" onClick={() => window.print()}><Printer size={15} />Print statement</button><button className="btn btn-quiet max-sm:hidden" onClick={onClose}>Close</button></>}>
      <div className="print-area rounded-2xl bg-white p-5 text-[13px] text-black">
        <div className="flex flex-wrap justify-between gap-3 border-b border-black/15 pb-3">
          <div><div className="text-base font-bold">{ctx.firm?.name ?? S.company}</div></div>
          <div className="text-right"><div className="font-bold">STATEMENT · BANK AND CASH DUES</div><div>{party.company}</div><div>As on {dmy(today())}</div></div>
        </div>
        <div className="scroll-thin overflow-x-auto">
          <table className="mt-3 w-full sm:min-w-[720px]">
            <thead><tr className="border-b border-black/15 text-left text-[11px] uppercase tracking-wide text-black/60"><th className="py-1.5">Date</th><th>Particulars</th><th className="paper-wide">Dues</th><th className="paper-wide text-right">Debit</th><th className="paper-wide text-right">Credit</th><th className="paper-wide text-right">Bank bal.</th><th className="paper-wide text-right">Cash bal.</th><th className="text-right">Total bal.</th><th className="no-print" /></tr></thead>
            <tbody>
              {rows.map(({ e, bk }, i) => {
                if (bk === "bank") rb += e.bill - e.paid; else rc += e.bill - e.paid;
                const pay = e.payId ? paymentsOf(ctx.db).find((x) => x.id === e.payId) : undefined;
                return (
                  <tr key={i} className="border-b border-black/10 align-top">
                    <td className="whitespace-nowrap py-1.5 pr-2">{dmy(e.date)}</td>
                    <td className="pr-2"><div className="font-medium">{e.title}</div><div className="num paper-phone">{e.bill ? `+ ${rs(e.bill)}` : e.paid ? `− ${rs(e.paid)}` : ""}{bk === "bank" ? " · bank" : " · cash"}</div>{e.detail && <div className="text-[11px] text-black/60">{e.detail}</div>}</td>
                    <td className="paper-wide pr-2">{bk === "bank" ? "Bank" : "Cash"}</td>
                    <td className="paper-wide whitespace-nowrap text-right">{e.bill ? rs(e.bill) : ""}</td>
                    <td className="paper-wide whitespace-nowrap text-right">{e.paid ? rs(e.paid) : ""}</td>
                    <td className="paper-wide whitespace-nowrap text-right">{rs(rb)}</td>
                    <td className="paper-wide whitespace-nowrap text-right">{rs(rc)}</td>
                    <td className="whitespace-nowrap text-right font-medium">{rs(rb + rc)}</td>
                    <td className="no-print pl-2 text-right"><span className="inline-flex items-center whitespace-nowrap">{pay && can && <button className="text-[11px] underline" onClick={() => onPay(pay, undefined, bk)}>Edit</button>}{pay && can && ctx.admin && <EntryDelete ctx={ctx} pay={pay} kind="customer" />}</span></td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={9} className="py-6 text-center text-black/50">Nothing yet.</td></tr>}
            </tbody>
            <tfoot><tr className="font-semibold"><td className="py-2" colSpan={2}>Total</td><td className="paper-wide" /><td className="paper-wide text-right">{rs(B.billed + C.billed)}</td><td className="paper-wide text-right">{rs(B.paid + C.paid)}</td><td className="paper-wide text-right">{rs(B.balance)}</td><td className="paper-wide text-right">{rs(C.balance)}</td><td className="text-right">{rs(B.balance + C.balance)}</td><td /></tr></tfoot>
          </table>
        </div>
      </div>
    </Drawer>
  );
}

/** A party's statement with running balance, printable. */
export function Statement({ ctx, party, kind, book = "bank", onClose, onPay }: { ctx: Ctx; party: Party; kind: LedgerKind; book?: Book; onClose: () => void; onPay: (x?: Payment, entry?: LedgerEntry) => void }) {
  const L = ledgerOf(ctx.db, party, kind, book);
  const isCash = kind === "customer" && book === "cash";
  const T = TITLE[kind];
  const can = canPay(ctx, kind);
  let run = 0;
  const phone = usePhone();
  const S = ctx.db.settings;
  return (
    <Drawer open wide title={party.company || party.name} sub={`${isCash ? "Cash dues" : kind === "customer" ? "Bank dues" : T.bal} ${rs(L.balance)}${L.overdue >= 1 ? ` · ${rs(L.overdue)} past due` : ""}${party.creditDays ? ` · ${party.creditDays} days credit` : ""}`} onClose={onClose}
      footer={<>{can && <button className="btn btn-primary" onClick={() => onPay(undefined, "payment")}><Plus size={15} />{T.pay}</button>}{!phone && <ExportMenu label="Export to Excel" up items={[
        { label: "Excel", run: () => downloadXlsx(`${fileName(ctx, kind, book)}-${slug(party.company || party.name)}`, [statementSheet(ctx, L, kind)]) },
        { label: "CSV", run: () => downloadCsv(`${fileName(ctx, kind, book)}-${slug(party.company || party.name)}`, statementSheet(ctx, L, kind)) },
      ]} />}{can && <button className="btn btn-quiet" onClick={() => onPay(undefined, "bill")}><Plus size={15} />Other entry</button>}<button className="btn btn-quiet" onClick={() => window.print()}><Printer size={15} />Print statement</button><button className="btn btn-quiet max-sm:hidden" onClick={onClose}>Close</button></>}>
      <div className="print-area rounded-2xl bg-white p-5 text-[13px] text-black">
        <div className="flex flex-wrap justify-between gap-3 border-b border-black/15 pb-3">
          {!ctx.firm && ctx.firms.length > 1 ? <div><div className="text-base font-bold">{ctx.firms.map((f) => f.name).join(" · ")}</div><div>All firms of the group · pick a firm on top for its own statement</div></div> : <div><div className="text-base font-bold">{S.company}</div><div>{S.city}{S.gstin ? ` · GSTIN ${S.gstin}` : ""}</div></div>}
          <div className="text-right"><div className="font-bold">{isCash ? "CASH DUES" : "STATEMENT OF ACCOUNT"}</div><div>{party.company}{party.gstin && !isCash ? ` · ${party.gstin}` : ""}</div><div>As on {dmy(today())}</div></div>
        </div>
        <div className="scroll-thin overflow-x-auto">
          <table className="mt-3 w-full sm:min-w-[560px]">
            <thead><tr className="border-b border-black/15 text-left text-[11px] uppercase tracking-wide text-black/60"><th className="py-1.5">Date</th><th>Particulars</th><th className="paper-wide text-right">{kind === "customer" ? "Debit" : "Bill"}</th><th className="paper-wide text-right">{kind === "customer" ? "Credit" : "Paid"}</th><th className="text-right">Balance</th><th className="no-print" /></tr></thead>
            <tbody>
              {L.entries.map((e, i) => {
                run += e.bill - e.paid;
                const pay = e.payId ? paymentsOf(ctx.db).find((x) => x.id === e.payId) : undefined;
                return (
                  <tr key={i} className="border-b border-black/10 align-top">
                    <td className="whitespace-nowrap py-1.5 pr-2">{dmy(e.date)}</td>
                    <td className="pr-2"><div className="font-medium">{e.title}</div><div className="num paper-phone">{e.bill ? `+ ${rs(e.bill)}` : e.paid ? `− ${rs(e.paid)}` : ""}</div>{e.detail && <div className="text-[11px] text-black/60">{e.detail}</div>}{e.ref && (e.open ?? 0) >= 1 && e.due && daysSince(e.due) > 0 && <div className="text-[11px] text-red-700">{rs(e.open ?? 0)} open · {daysSince(e.due)} days past due</div>}</td>
                    <td className="paper-wide whitespace-nowrap text-right">{e.bill ? rs(e.bill) : ""}</td>
                    <td className="paper-wide whitespace-nowrap text-right">{e.paid ? rs(e.paid) : ""}</td>
                    <td className="whitespace-nowrap text-right font-medium">{rs(run)}</td>
                    <td className="no-print pl-2 text-right"><span className="inline-flex items-center whitespace-nowrap">{pay && can && <button className="text-[11px] underline" onClick={() => onPay(pay)}>Edit</button>}{pay && can && ctx.admin && <EntryDelete ctx={ctx} pay={pay} kind={kind} />}</span></td>
                  </tr>
                );
              })}
              {!L.entries.length && <tr><td colSpan={6} className="py-6 text-center text-black/50">Nothing yet.</td></tr>}
            </tbody>
            <tfoot><tr className="font-semibold"><td className="py-2" colSpan={2}>Total</td><td className="paper-wide text-right">{rs(L.billed)}</td><td className="paper-wide text-right">{rs(L.paid)}</td><td className="text-right">{rs(L.balance)}</td><td /></tr></tfoot>
          </table>
        </div>
        {kind === "factory" && <FactoryBlocks ctx={ctx} party={party} />}
        <p className="mt-3 text-[11px] text-black/60">{L.balance >= 0 ? (kind === "customer" ? `Balance due from ${party.company}: ${rs(L.balance)}` : `Balance payable to ${party.company}: ${rs(L.balance)}`) : `Advance of ${rs(-L.balance)}`}</p>
      </div>
    </Drawer>
  );
}

/** On a factory's statement: the blocks lying there now. */
function FactoryBlocks({ ctx, party }: { ctx: Ctx; party: Party }) {
  const bs = blocksAt(ctx.db, party);
  return (
    <div className="mt-4 border-t border-black/15 pt-3">
      <div className="font-bold">Blocks at this factory: {bs.length}{bs.length ? ` · ${nt(bs.reduce((a, b) => a + (b.tonnes || b.billedTonnes), 0))} t` : ""}</div>
      {bs.length > 0 && (
        <table className="mt-1.5 w-full">
          <thead><tr className="border-b border-black/15 text-left text-[11px] uppercase tracking-wide text-black/60"><th className="py-1.5">Block no.</th><th>Quality</th><th>Received</th><th className="text-right">Weight</th></tr></thead>
          <tbody>{bs.map((b) => <tr key={b.id} className="border-b border-black/10"><td className="py-1.5 pr-2 font-medium">{b.no}</td><td className="pr-2">{b.variety}</td><td className="whitespace-nowrap pr-2">{b.receivedOn ? dmy(b.receivedOn) : "—"}</td><td className="whitespace-nowrap text-right">{nt(b.tonnes || b.billedTonnes)} t</td></tr>)}</tbody>
        </table>
      )}
    </div>
  );
}

const MODES: PayMode[] = ["cash", "bank", "upi", "cheque", "other"];

/**
 * Any ledger entry: a receipt or payment (optionally against one bill), an opening balance, a bill or charge that is not
 * in Sankhya OS, or a credit / debit note that lowers the balance. Opens with or without a party chosen.
 */
export function PaymentForm({ ctx, party: given, kind, initial, doc, amount, entry: startAs, book: startBook = "bank", onClose }: { ctx: Ctx; party: Party | null; kind: LedgerKind; initial?: Payment; doc?: PayDoc; amount?: number; entry?: LedgerEntry; book?: Book; onClose: () => void }) {
  const dir = kind === "customer" ? "in" : "out";
  const side = kind === "customer" ? 0 : 1;
  const [partyId, setPartyId] = useState(given?.id ?? initial?.partyId ?? "");
  const party = ctx.db.parties.find((p) => p.id === partyId) ?? given ?? null;
  const parties = ctx.db.parties.filter((p) => p.kind === KIND_OF[kind] && !p.ownFirm);
  const [x, setX] = useState<Payment>(() => initial ? { ...initial, entry: initial.entry ?? "payment" } : { id: "", date: today(), partyId: given?.id ?? "", dir, amount: amount ?? 0, mode: kind === "customer" && startBook === "cash" ? "cash" : "bank", ref: kind === "customer" && startBook === "cash" && (startAs ?? "payment") === "payment" ? nextVoucher(ctx.db, dir) : "", note: "", doc, by: ctx.me?.name ?? "", entry: startAs ?? "payment", title: "", ...(kind === "customer" && startBook === "cash" ? { book: "cash" as const } : {}) });
  const book: Book = kind === "customer" ? bookOf(x) : "bank";
  const [err, setErr] = useState("");
  const isPay = (x.entry ?? "payment") === "payment";
  const bw = billWise(ctx.db.settings, kind);
  const bills = party ? openBills(ctx.db, party, kind, book) : [];
  const docKey = x.doc ? `${x.doc.kind}:${x.doc.id}` : "";
  const picked = bills.find((b) => b.ref && `${b.ref.kind}:${b.ref.id}` === docKey);
  const L = party ? ledgerOf(ctx.db, party, kind, book) : null;
  const ENTRIES: LedgerEntry[] = ["payment", "opening", "bill", "credit"];
  const raises = isCharge(x);
  // Things to confirm before saving: more money than is owed (kept as an advance).
  const [sure, setSure] = useState(false);
  const edit = (p: Partial<Payment>) => { setSure(false); setErr(""); setX((v) => ({ ...v, ...p })); };
  const mineBefore = initial && isMoney(initial) ? initial.amount : 0; // editing: this entry is already counted
  const owedNow = picked ? (picked.open ?? 0) + (initial?.doc && x.doc && initial.doc.id === x.doc.id ? mineBefore : 0) : Math.max(0, (L?.balance ?? 0) + mineBefore);
  const extra = isPay && party && !x.advance ? Math.round(x.amount - owedNow) : 0;
  const warnings = [
    extra >= 1 && `This is ${rs(extra)} more than ${picked ? "this bill's balance" : "they owe"} (${rs(owedNow)}). The extra is kept as an advance${dir === "in" ? " and settles their next invoices first" : ""}. Check the amount.`,
  ].filter(Boolean) as string[];
  const save = () => {
    if (!party) return setErr(`Choose the ${TITLE[kind].who.toLowerCase()}.`);
    if (!x.date) return setErr("Enter the date.");
    if (!(x.amount > 0)) return setErr("Enter the amount.");
    if (warnings.length && !sure) { setSure(true); return setErr(warnings.length > 1 ? "Check the two notes below, then press Save anyway." : "Check the note below, then press Save anyway."); }
    if (!isPay && x.entry !== "opening" && !(x.title ?? "").trim()) return setErr("Write what it is for.");
    const out: Payment = { ...x, id: x.id || uid(), partyId: party.id, dir, ref: x.ref.trim().toUpperCase(), note: x.note.trim(), title: (x.title ?? "").trim() };
    if (!out.doc || raises) delete out.doc;
    if (!out.advance || out.doc || !isPay) delete out.advance;
    if (out.entry === "payment") delete out.entry;
    if (!out.title) delete out.title;
    if (kind !== "customer" || out.book !== "cash") delete out.book;
    ctx.update((d) => {
      d.payments ??= [];
      const i = d.payments.findIndex((y) => y.id === out.id);
      if (i >= 0) d.payments[i] = out; else d.payments.push(out);
      syncPaid(d, party.id);
    });
    ctx.say(isPay ? `${rs(out.amount)} ${dir === "in" ? "received from" : "paid to"} ${party.company}` : `${ENTRY_LABEL[x.entry!][side]} of ${rs(out.amount)} added for ${party.company}`, "good");
    onClose();
  };
  const del = () => { ctx.update((d) => { deletePayments(d, [x.id]); }); ctx.say("Entry deleted", "good"); onClose(); };
  return (
    <Drawer open title={initial ? "Edit entry" : party ? `New entry · ${party.company}` : "New ledger entry"} sub={L ? `${kind === "customer" ? BOOK_LABEL[book] : TITLE[kind].bal} now ${rs(L.balance)}` : `Pick the ${TITLE[kind].who.toLowerCase()} and what kind of entry it is.`} onClose={onClose}
      footer={<><button className="btn btn-primary" onClick={save}>{sure && warnings.length ? "Save anyway" : "Save"}</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}{initial && ctx.admin && <DelButton onYes={del} />}</>}>
      <Grid>
        {!given && !initial && <F label={`${TITLE[kind].who} *`} span={2} box hint={!parties.length ? `Add them under Masters first` : undefined}>
          <Pick align="left" onPick={setPartyId} placeholder={party ? party.company : `Choose ${TITLE[kind].who.toLowerCase()}`} search="Search name, city…" empty="No match" options={parties.map((p) => ({ v: p.id, l: p.company || p.name, sub: [p.city, p.phone].filter(Boolean).join(" · ") }))} />
        </F>}
        {kind === "customer" && <F label="Dues *" span={2} box>
          <div className="flex flex-wrap gap-1.5">{(["bank", "cash"] as Book[]).map((b) => <button key={b} type="button" className="chip" data-on={book === b} onClick={() => edit({ book: b, doc: undefined, advance: undefined })}>{BOOK_LABEL[b]}</button>)}</div>
          <span className="mt-1.5 block text-[0.78rem] text-ink-3">{book === "cash" ? "Settles the cash part: actual rate above the billed rate." : "Settles the billed amounts on invoices and job work bills."}</span>
        </F>}
        <F label="Entry *" span={2} box>
          <div className="flex flex-wrap gap-1.5">{ENTRIES.map((e) => <button key={e} type="button" className="chip" data-on={(x.entry ?? "payment") === e} onClick={() => setX({ ...x, entry: e, ...(e !== "payment" ? { doc: undefined } : {}) })}>{ENTRY_LABEL[e][side]}</button>)}</div>
          <span className="mt-1.5 block text-[0.78rem] text-ink-3">{isPay ? (dir === "in" ? "Money received. Lowers what they owe." : "Money paid. Lowers what you owe.") : raises ? (x.entry === "opening" ? "What was owed before you started using Sankhya OS." : "A bill or charge not made in Sankhya OS. Raises the balance.") : "A discount, return or claim. Lowers the balance."}</span>
        </F>
        <F label="Date *"><TextIn type="date" value={x.date} onChange={(v) => edit({ date: v })} /></F>
        <F label="Amount *" hint={isPay && picked ? <button type="button" className="underline" onClick={() => edit({ amount: picked.open ?? 0 })}>Full balance of this bill {rs(picked.open ?? 0)}</button> : isPay && L && L.balance > 0 ? <button type="button" className="underline" onClick={() => edit({ amount: L.balance })}>Whole balance {rs(L.balance)}</button> : undefined}><NumIn value={x.amount} onChange={(v) => edit({ amount: v })} suffix="₹" /></F>
        {!isPay && <F label={x.entry === "opening" ? "Details" : "What it is for *"} span={2}><TextIn value={x.title ?? ""} onChange={(v) => setX({ ...x, title: v })} placeholder={x.entry === "opening" ? "Balance as on 1 April from the old books" : x.entry === "bill" ? (kind === "factory" ? "Yard rent, loading, crane" : side ? "Crane hire, old block bill, diesel" : "Old invoice, cutting charge, freight") : "Rate difference, broken slabs returned"} /></F>}
        {!isPay && <F label="Bill / note no."><TextIn value={x.ref} onChange={(v) => setX({ ...x, ref: v })} upper /></F>}
        {isPay && <F label="Mode *" span={2} box><div className="flex flex-wrap gap-1.5">{MODES.map((m) => <button key={m} type="button" className="chip" data-on={x.mode === m} onClick={() => edit({ mode: m, ref: m === "cash" && !x.ref.trim() ? nextVoucher(ctx.db, dir) : x.ref })}>{MODE_LABEL[m]}</button>)}</div></F>}
        {isPay && <F label={x.mode === "cheque" ? "Cheque no." : x.mode === "upi" ? "UPI reference" : x.mode === "cash" ? "Receipt / voucher no." : "UTR / reference no. (optional)"}><TextIn value={x.ref} onChange={(v) => edit({ ref: v })} upper /></F>}
        <F label={isPay ? (dir === "in" ? "Received by" : "Paid by") : "Entered by"}><TextIn value={x.by ?? ""} onChange={(v) => setX({ ...x, by: v })} /></F>
        {isPay && party && (bw || !!initial?.doc || !!initial?.advance || !!doc) && <F label={bw ? "Bill no. reference" : "Against bill"} span={2} hint={bw ? (bills.length ? "Pick the bill it settles, or Advance if no bill is made yet. Left on “oldest bill first”, it settles the earliest bill by date." : "No open bills: mark it Advance, or leave it to settle the next bills.") : bills.length ? "Leave on “oldest bill first” to settle the earliest bills" : "No open bills"}>
          <Sel value={x.advance ? "advance" : docKey} onChange={(v) => { if (v === "advance") { edit({ doc: undefined, advance: true }); return; } const b = bills.find((y) => y.ref && `${y.ref.kind}:${y.ref.id}` === v); edit({ doc: b?.ref, advance: undefined, amount: x.amount || (b?.open ?? 0) }); }} placeholder="Oldest bill first (auto)" options={[...bills.map((b) => ({ v: `${b.ref!.kind}:${b.ref!.id}`, l: `${b.doc || b.title} · ${dmy(b.date)} · ${rs(b.open ?? 0)} open` })), { v: "advance", l: "Advance (no bill yet)" }]} />
        </F>}
        <F label="Note" span={2}><TextIn value={x.note} onChange={(v) => setX({ ...x, note: v })} placeholder={isPay ? (dir === "in" ? "Part payment, balance next week" : "Paid at the yard") : ""} /></F>
      </Grid>
      {warnings.map((w) => <div key={w} className="mt-4"><Note tone={sure ? "neg" : "warn"}>{w}</Note></div>)}
      {isPay && x.mode === "cash" && dir === "out" && x.amount > 10000 && x.amount < 200000 && <div className="mt-4"><Note tone="warn">A business expense paid in cash above ₹10,000 in a day to one party is not allowed as a deduction (section 40A(3)). Pay by bank or cheque.</Note></div>}
    </Drawer>
  );
}

/** Next cash voucher no.: RV/0001 for money received, PV/0001 for money paid. */
function nextVoucher(db: Ctx["db"], dir: "in" | "out") {
  const pre = dir === "in" ? "RV/" : "PV/";
  const n = paymentsOf(db).reduce((m, y) => (y.ref?.startsWith(pre) ? Math.max(m, Number(y.ref.slice(pre.length)) || 0) : m), 0);
  return `${pre}${String(n + 1).padStart(4, "0")}`;
}

export const balanceBadge = (b: number) => (b >= 1 ? <Badge tone="warn">{rs(b)} due</Badge> : <Badge tone="good">Settled</Badge>);

// ─── Export: the ledger as CSV or Excel ───

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "party";
const fileName = (ctx: Ctx, kind: LedgerKind, book: Book = "bank") => `sankhyaos-${kind === "customer" ? (book === "cash" ? "cash-dues" : "receivables") : `${kind}-payables`}-${slug(ctx.db.settings.company || "company")}-${today()}`;
const isoDay = (d?: string) => (d ? d.slice(0, 10) : "");

/** One row per party: billed, received or paid, balance, advance, past due. */
function balancesSheet(rows: Ledger[], kind: LedgerKind): Sheet {
  const T = TITLE[kind];
  return {
    name: "Balances",
    head: [T.who, "City", "Phone", "GSTIN", kind === "customer" ? "Billed" : "Bills", kind === "customer" ? "Received" : "Paid", T.owes, "Advance", "Past due", kind === "customer" ? "Last receipt" : "Last payment"],
    rows: rows.map((l) => [l.party.company || l.party.name, l.party.city, l.party.phone, l.party.gstin, l.billed, l.paid, Math.max(0, l.balance), Math.max(0, -l.balance), l.overdue, isoDay(l.lastPay)]),
    money: [4, 5, 6, 7, 8],
  };
}

/** Every bill, receipt or payment of every party, with the running balance of each party. */
function entriesSheet(ctx: Ctx, rows: Ledger[], kind: LedgerKind): Sheet {
  const out: Sheet["rows"] = [];
  for (const l of rows) {
    let run = 0;
    for (const e of l.entries) {
      run += e.bill - e.paid;
      const pay = e.payId ? paymentsOf(ctx.db).find((x) => x.id === e.payId) : undefined;
      out.push([isoDay(e.date), l.party.company || l.party.name, e.doc, e.title, e.detail ?? "", pay ? MODE_LABEL[pay.mode] : "", e.bill || null, e.paid || null, run, e.ref && e.open ? e.open : null, isoDay(e.due)]);
    }
  }
  return { name: "Entries", head: ["Date", TITLE[kind].who, "Doc / ref", "Particulars", "Details", "Mode", kind === "customer" ? "Billed" : "Bill", kind === "customer" ? "Received" : "Paid", "Balance", "Still open on bill", "Due on"], rows: out, money: [6, 7, 8, 9] };
}

/** One party's statement, as printed, with its running balance. */
function statementSheet(ctx: Ctx, L: Ledger, kind: LedgerKind): Sheet {
  const s = entriesSheet(ctx, [L], kind);
  return { ...s, name: (L.party.company || L.party.name || "Statement").slice(0, 31), head: s.head.filter((_, i) => i !== 1), rows: s.rows.map((r) => r.filter((_, i) => i !== 1)), money: [5, 6, 7, 8] };
}
