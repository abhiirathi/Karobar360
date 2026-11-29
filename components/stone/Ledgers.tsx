"use client";
import { useMemo, useState } from "react";
import { HandCoins, Plus, Printer, Trash2 } from "lucide-react";
import { daysSince, dmy, lakh, rs, today, uid } from "@/lib/stone/calc";
import { jobsOf } from "@/lib/stone/jobwork";
import { MODE_LABEL, ledgerOf, ledgers, openBills, paymentsOf, syncPaid, type Ledger, type LedgerKind } from "@/lib/stone/ledger";
import type { Party, PayDoc, PayMode, Payment } from "@/lib/stone/types";
import type { Ctx } from "./StoneApp";
import { Badge, Drawer, F, Grid, Note, NumIn, Sel, Seg, Stat, Table, TextIn, type Col } from "./ui";

export type LedgerTab = "customer" | "supplier" | "transporter" | "jobwork";

const TITLE: Record<LedgerKind, { who: string; owes: string; pay: string; bal: string }> = {
  customer: { who: "Customer", owes: "Owes you", pay: "Record receipt", bal: "Receivable" },
  supplier: { who: "Supplier", owes: "You owe", pay: "Record payment", bal: "Payable" },
  transporter: { who: "Transporter", owes: "You owe", pay: "Record payment", bal: "Payable" },
  jobworker: { who: "Job worker", owes: "You owe", pay: "Record payment", bal: "Payable" },
};

/** Who may record money for a kind of party. */
export const canPay = (ctx: Ctx, k: LedgerKind) => (k === "customer" ? ctx.edit("sales") || ctx.edit("jobwork") : k === "jobworker" ? ctx.edit("blocks") || ctx.edit("jobwork") : ctx.edit("blocks"));

/** Ledgers: receivables from customers, payables to suppliers, transporters and job workers. */
export default function Ledgers({ ctx, tab }: { ctx: Ctx; tab: LedgerTab }) {
  const { db } = ctx;
  const [open, setOpen] = useState<{ p: Party; k: LedgerKind } | null>(null);
  const [pay, setPay] = useState<{ p: Party; k: LedgerKind; x?: Payment } | null>(null);
  const [side, setSide] = useState<"out" | "in">("out");
  const kind: LedgerKind = tab === "jobwork" ? (side === "out" ? "jobworker" : "customer") : tab;
  const all = useMemo(() => {
    const ls = ledgers(db, kind);
    if (tab !== "jobwork" || kind !== "customer") return ls;
    const jwCust = new Set(jobsOf(db).map((o) => o.customerId));
    return ls.filter((l) => jwCust.has(l.party.id));
  }, [db, kind, tab]);
  const T = TITLE[kind];
  const [show, setShow] = useState<"open" | "all">("open");
  const rows = (show === "open" ? all.filter((l) => Math.abs(l.balance) >= 1) : all).sort((a, b) => b.balance - a.balance);
  const bal = all.reduce((a, l) => a + l.balance, 0);
  const over = all.reduce((a, l) => a + l.overdue, 0);
  const dir = kind === "customer" ? "in" : "out";
  const ids = new Set(all.map((l) => l.party.id));
  const recent = paymentsOf(db).filter((x) => x.dir === dir && ids.has(x.partyId) && daysSince(x.date) <= 30);
  const cash = recent.filter((x) => x.mode === "cash").reduce((a, x) => a + x.amount, 0);
  const can = canPay(ctx, kind);

  const cols: Col<Ledger & { id: string }>[] = [
    { key: "p", label: T.who, render: (l) => <div><div className="font-medium">{l.party.company || l.party.name}</div><div className="text-[0.8rem] text-ink-3">{[l.party.city, l.party.phone].filter(Boolean).join(" · ")}</div></div>, sort: (l) => l.party.company },
    { key: "b", label: kind === "customer" ? "Billed" : "Bills", align: "right", render: (l) => rs(l.billed), sort: (l) => l.billed },
    { key: "pd", label: kind === "customer" ? "Received" : "Paid", align: "right", render: (l) => rs(l.paid), sort: (l) => l.paid },
    { key: "bal", label: T.owes, align: "right", render: (l) => <span className={`font-semibold ${l.balance < 0 ? "text-accent" : ""}`}>{l.balance < 0 ? `${rs(-l.balance)} advance` : rs(l.balance)}</span>, sort: (l) => l.balance },
    { key: "o", label: "Past due", align: "right", render: (l) => (l.overdue >= 1 ? <span className="text-neg">{rs(l.overdue)}</span> : <span className="text-ink-3">—</span>), sort: (l) => l.overdue },
    { key: "lp", label: kind === "customer" ? "Last receipt" : "Last payment", render: (l) => (l.lastPay ? <span className="num whitespace-nowrap">{dmy(l.lastPay)}</span> : <span className="text-ink-3">—</span>), sort: (l) => l.lastPay ?? "" },
    ...(can ? [{ key: "a", label: "", render: (l: Ledger) => <div className="flex justify-end" onClick={(e) => e.stopPropagation()}><button className="btn btn-quiet btn-sm" onClick={() => setPay({ p: l.party, k: kind })}><HandCoins size={13} />{kind === "customer" ? "Receipt" : "Pay"}</button></div> }] : []),
  ];

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={kind === "customer" ? "To collect" : "To pay"} value={lakh(Math.max(0, bal))} sub={`${all.filter((l) => l.balance >= 1).length} ${kind === "customer" ? "customers" : "parties"} with a balance`} />
        <Stat label="Past credit days" value={lakh(over)} sub={over ? `${all.filter((l) => l.overdue >= 1).length} parties` : "Nothing overdue"} tone={over ? "neg" : "good"} />
        <Stat label={kind === "customer" ? "Received, last 30 days" : "Paid, last 30 days"} value={lakh(recent.reduce((a, x) => a + x.amount, 0))} sub={`${recent.length} entries · cash ${lakh(cash)}`} />
        <Stat label="Advances" value={lakh(all.reduce((a, l) => a + (l.balance < 0 ? -l.balance : 0), 0))} sub={kind === "customer" ? "Received ahead of bills" : "Paid ahead of bills"} />
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        {tab === "jobwork" && <Seg value={side} onChange={setSide} tabs={[{ key: "out", label: "Job workers you owe" }, { key: "in", label: "Job work customers who owe you" }]} />}
        <Seg value={show} onChange={setShow} tabs={[{ key: "open", label: "With a balance", count: all.filter((l) => Math.abs(l.balance) >= 1).length }, { key: "all", label: "All", count: all.length }]} />
      </div>

      <div className="mt-4">
        <Table rows={rows.map((l) => ({ ...l, id: l.party.id }))} cols={cols} onRow={(l) => setOpen({ p: l.party, k: kind })} search={(l) => `${l.party.company} ${l.party.name} ${l.party.city} ${l.party.phone}`}
          empty={kind === "customer" ? "No customer has a bill yet. Sales invoices and job work bills show up here." : kind === "supplier" ? "No supplier bills yet. Block purchases, slabs bought and stores bought show up here." : kind === "transporter" ? "No freight yet. Pick the transporter on a purchase or sale and the freight shows up here." : "No job work charges yet. Blocks sent out for job work show up here."} />
        <p className="mt-2 text-[0.8rem] text-ink-3">Click a {T.who.toLowerCase()} for the full statement. {kind === "customer" ? "Invoices ticked “received” before ledgers count as paid on that date." : "Bills come from your purchases; payments you record here settle them, oldest first unless you pick a bill."}</p>
      </div>

      {open && <Statement ctx={ctx} party={db.parties.find((p) => p.id === open.p.id) ?? open.p} kind={open.k} onClose={() => setOpen(null)} onPay={(x) => setPay({ p: open.p, k: open.k, x })} />}
      {pay && <PaymentForm ctx={ctx} party={pay.p} kind={pay.k} initial={pay.x} onClose={() => setPay(null)} />}
    </div>
  );
}

/** A party's statement with running balance, printable. */
export function Statement({ ctx, party, kind, onClose, onPay }: { ctx: Ctx; party: Party; kind: LedgerKind; onClose: () => void; onPay: (x?: Payment) => void }) {
  const L = ledgerOf(ctx.db, party, kind);
  const T = TITLE[kind];
  const can = canPay(ctx, kind);
  let run = 0;
  const S = ctx.db.settings;
  return (
    <Drawer open wide title={party.company || party.name} sub={`${T.bal} ${rs(L.balance)}${L.overdue >= 1 ? ` · ${rs(L.overdue)} past due` : ""}${party.creditDays ? ` · ${party.creditDays} days credit` : ""}`} onClose={onClose}
      footer={<>{can && <button className="btn btn-primary" onClick={() => onPay()}><Plus size={15} />{T.pay}</button>}<button className="btn btn-quiet" onClick={() => window.print()}><Printer size={15} />Print statement</button><button className="btn btn-quiet" onClick={onClose}>Close</button></>}>
      <div className="print-area rounded-2xl bg-white p-5 text-[13px] text-black">
        <div className="flex flex-wrap justify-between gap-3 border-b border-black/15 pb-3">
          {!ctx.firm && ctx.firms.length > 1 ? <div><div className="text-base font-bold">{ctx.firms.map((f) => f.name).join(" · ")}</div><div>All firms of the group · pick a firm on top for its own statement</div></div> : <div><div className="text-base font-bold">{S.company}</div><div>{S.city}{S.gstin ? ` · GSTIN ${S.gstin}` : ""}</div></div>}
          <div className="text-right"><div className="font-bold">STATEMENT OF ACCOUNT</div><div>{party.company}{party.gstin ? ` · ${party.gstin}` : ""}</div><div>As on {dmy(today())}</div></div>
        </div>
        <div className="scroll-thin overflow-x-auto">
          <table className="mt-3 w-full min-w-[560px]">
            <thead><tr className="border-b border-black/15 text-left text-[11px] uppercase tracking-wide text-black/60"><th className="py-1.5">Date</th><th>Particulars</th><th className="text-right">{kind === "customer" ? "Debit" : "Bill"}</th><th className="text-right">{kind === "customer" ? "Credit" : "Paid"}</th><th className="text-right">Balance</th><th className="no-print" /></tr></thead>
            <tbody>
              {L.entries.map((e, i) => {
                run += e.bill - e.paid;
                const pay = e.payId ? paymentsOf(ctx.db).find((x) => x.id === e.payId) : undefined;
                return (
                  <tr key={i} className="border-b border-black/10 align-top">
                    <td className="whitespace-nowrap py-1.5 pr-2">{dmy(e.date)}</td>
                    <td className="pr-2"><div className="font-medium">{e.title}</div>{e.detail && <div className="text-[11px] text-black/60">{e.detail}</div>}{e.ref && (e.open ?? 0) >= 1 && e.due && daysSince(e.due) > 0 && <div className="text-[11px] text-red-700">{rs(e.open ?? 0)} open · {daysSince(e.due)} days past due</div>}</td>
                    <td className="whitespace-nowrap text-right">{e.bill ? rs(e.bill) : ""}</td>
                    <td className="whitespace-nowrap text-right">{e.paid ? rs(e.paid) : ""}</td>
                    <td className="whitespace-nowrap text-right font-medium">{rs(run)}</td>
                    <td className="no-print pl-2 text-right">{pay && can && <button className="text-[11px] underline" onClick={() => onPay(pay)}>Edit</button>}</td>
                  </tr>
                );
              })}
              {!L.entries.length && <tr><td colSpan={6} className="py-6 text-center text-black/50">Nothing yet.</td></tr>}
            </tbody>
            <tfoot><tr className="font-semibold"><td className="py-2" colSpan={2}>Total</td><td className="text-right">{rs(L.billed)}</td><td className="text-right">{rs(L.paid)}</td><td className="text-right">{rs(L.balance)}</td><td /></tr></tfoot>
          </table>
        </div>
        <p className="mt-3 text-[11px] text-black/60">{L.balance >= 0 ? (kind === "customer" ? `Balance due from ${party.company}: ${rs(L.balance)}` : `Balance payable to ${party.company}: ${rs(L.balance)}`) : `Advance of ${rs(-L.balance)}`}</p>
      </div>
    </Drawer>
  );
}

const MODES: PayMode[] = ["cash", "bank", "upi", "cheque", "other"];

/** A receipt from a customer or a payment to a supplier, transporter or job worker, optionally against one bill. */
export function PaymentForm({ ctx, party, kind, initial, doc, amount, onClose }: { ctx: Ctx; party: Party; kind: LedgerKind; initial?: Payment; doc?: PayDoc; amount?: number; onClose: () => void }) {
  const bills = openBills(ctx.db, party, kind);
  const dir = kind === "customer" ? "in" : "out";
  const [x, setX] = useState<Payment>(() => initial ? { ...initial } : { id: "", date: today(), partyId: party.id, dir, amount: amount ?? 0, mode: "bank", ref: "", note: "", doc, by: ctx.me?.name ?? "" });
  const [err, setErr] = useState("");
  const docKey = x.doc ? `${x.doc.kind}:${x.doc.id}` : "";
  const picked = bills.find((b) => b.ref && `${b.ref.kind}:${b.ref.id}` === docKey);
  const L = ledgerOf(ctx.db, party, kind);
  const save = () => {
    if (!x.date) return setErr("Enter the date.");
    if (!(x.amount > 0)) return setErr("Enter the amount.");
    if (x.mode !== "cash" && !x.ref.trim()) return setErr(x.mode === "cheque" ? "Enter the cheque no." : x.mode === "upi" ? "Enter the UPI reference." : "Enter the UTR / reference no.");
    const out: Payment = { ...x, id: x.id || uid(), ref: x.ref.trim().toUpperCase(), note: x.note.trim() };
    if (!out.doc) delete out.doc;
    ctx.update((d) => {
      d.payments ??= [];
      const i = d.payments.findIndex((y) => y.id === out.id);
      if (i >= 0) d.payments[i] = out; else d.payments.push(out);
      syncPaid(d, party.id);
    });
    ctx.say(`${rs(out.amount)} ${dir === "in" ? "received from" : "paid to"} ${party.company}`, "good");
    onClose();
  };
  const del = () => { ctx.update((d) => { d.payments = (d.payments ?? []).filter((y) => y.id !== x.id); }); onClose(); };
  return (
    <Drawer open title={`${initial ? "Edit " : ""}${dir === "in" ? "Receipt from" : "Payment to"} ${party.company}`} sub={`${TITLE[kind].bal} now ${rs(L.balance)}`} onClose={onClose}
      footer={<><button className="btn btn-primary" onClick={save}>Save</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}{initial && <button className="btn btn-quiet btn-sm ml-auto !text-neg" onClick={del}><Trash2 size={14} />Delete</button>}</>}>
      <Grid>
        <F label="Date *"><TextIn type="date" value={x.date} onChange={(v) => setX({ ...x, date: v })} /></F>
        <F label="Amount *" hint={picked ? <button type="button" className="underline" onClick={() => setX({ ...x, amount: picked.open ?? 0 })}>Full balance of this bill {rs(picked.open ?? 0)}</button> : L.balance > 0 ? <button type="button" className="underline" onClick={() => setX({ ...x, amount: L.balance })}>Whole balance {rs(L.balance)}</button> : undefined}><NumIn value={x.amount} onChange={(v) => setX({ ...x, amount: v })} suffix="₹" /></F>
        <F label="Mode *" span={2} box><div className="flex flex-wrap gap-1.5">{MODES.map((m) => <button key={m} type="button" className="chip" data-on={x.mode === m} onClick={() => setX({ ...x, mode: m })}>{MODE_LABEL[m]}</button>)}</div></F>
        <F label={x.mode === "cheque" ? "Cheque no." : x.mode === "upi" ? "UPI reference" : x.mode === "cash" ? "Receipt / voucher no." : "UTR / reference no."} req={x.mode !== "cash"}><TextIn value={x.ref} onChange={(v) => setX({ ...x, ref: v })} upper /></F>
        <F label={dir === "in" ? "Received by" : "Paid by"}><TextIn value={x.by ?? ""} onChange={(v) => setX({ ...x, by: v })} /></F>
        <F label="Against bill" span={2} hint={bills.length ? "Leave on account to settle the oldest bills first" : "No open bills"}>
          <Sel value={docKey} onChange={(v) => { const b = bills.find((y) => y.ref && `${y.ref.kind}:${y.ref.id}` === v); setX({ ...x, doc: b?.ref, amount: x.amount || (b?.open ?? 0) }); }} placeholder="On account" options={bills.map((b) => ({ v: `${b.ref!.kind}:${b.ref!.id}`, l: `${b.title} · ${dmy(b.date)} · ${rs(b.open ?? 0)} open` }))} />
        </F>
        <F label="Note" span={2}><TextIn value={x.note} onChange={(v) => setX({ ...x, note: v })} placeholder={dir === "in" ? "Part payment, balance next week" : "Paid at the yard"} /></F>
      </Grid>
      {x.mode === "cash" && x.amount >= 200000 && <div className="mt-4"><Note tone="warn">{dir === "in" ? "Taking ₹2 lakh or more in cash from one person in a day, or for one bill, is not allowed under section 269ST of the Income Tax Act. The penalty equals the amount. Take it by bank or cheque." : "A business expense paid in cash above ₹10,000 in a day to one party is not allowed as a deduction (section 40A(3)). Pay by bank or cheque."}</Note></div>}
      {x.mode === "cash" && dir === "out" && x.amount > 10000 && x.amount < 200000 && <div className="mt-4"><Note tone="warn">A business expense paid in cash above ₹10,000 in a day to one party is not allowed as a deduction (section 40A(3)). Pay by bank or cheque.</Note></div>}
    </Drawer>
  );
}

export const balanceBadge = (b: number) => (b >= 1 ? <Badge tone="warn">{rs(b)} due</Badge> : <Badge tone="good">Settled</Badge>);
