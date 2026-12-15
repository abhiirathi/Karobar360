// Email updates to the owner: customers past their credit, and a sales summary. Each one the owner switches on runs on
// its own schedule. The schedule is the calendar, so the server needs to remember nothing between runs:
//   every week: Mondays · every 15 days: the 1st and the 16th · every month: the 1st (all India time).
// The website and installed app are sent by a daily job on the server (app/api/cron/reminders). The pen drive sends its
// own when it is online on or after a scheduled day, and keeps the day it last sent in `sent`.
// Pure: used by the browser, the pen drive and the server alike.
import { daysSince, isInternal, n0, rsAlways as rs, saleTaxable } from "./calc";
import { isMoney, ledgers, paymentsOf, receivedOn } from "./ledger";
import type { StoneDB } from "./types";

export type Every = "week" | "fortnight" | "month";
export type ReminderKey = "dues" | "sales";
export type Reminders = {
  dues?: { on: boolean; every: Every; after: number };
  sales?: { on: boolean; every: Every };
  /** Pen drive only: the day (yyyy-mm-dd) each one was last sent, or switched on. */
  sent?: Partial<Record<ReminderKey, string>>;
};

export const EVERY: { key: Every; label: string; when: string; days: number }[] = [
  { key: "week", label: "Every week", when: "on Mondays", days: 7 },
  { key: "fortnight", label: "Every 15 days", when: "on the 1st and 16th", days: 15 },
  { key: "month", label: "Every month", when: "on the 1st", days: 30 },
];
export const AFTER: { key: number; label: string }[] = [
  { key: 0, label: "As soon as credit days run out" },
  { key: 10, label: "10 days past credit" },
  { key: 30, label: "30 days past credit" },
];
export const DUES_DEFAULT = { on: false, every: "week" as Every, after: 10 };
export const SALES_DEFAULT = { on: false, every: "week" as Every };

/** Today in India time, as yyyy-mm-dd. */
export const todayIST = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);

/** Is this day one of the schedule's days? */
export function scheduled(every: Every, iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  if (every === "week") return d.getUTCDay() === 1;
  if (every === "fortnight") return d.getUTCDate() === 1 || d.getUTCDate() === 16;
  return d.getUTCDate() === 1;
}

/** The latest scheduled day on or before this one. */
export function lastSlot(every: Every, iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  for (let i = 0; i < 32; i++) {
    const x = d.toISOString().slice(0, 10);
    if (scheduled(every, x)) return x;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return iso;
}

/** Pen drive: a scheduled day has come since it last sent (or was switched on). */
export const dueSince = (every: Every, sent: string | undefined, today: string) => !!sent && sent < lastSlot(every, today);

/** The reminders switched on that fall due today on the server's calendar. */
export function dueToday(r: Reminders | undefined, today: string): ReminderKey[] {
  const out: ReminderKey[] = [];
  if (r?.dues?.on && scheduled(r.dues.every, today)) out.push("dues");
  if (r?.sales?.on && scheduled(r.sales.every, today)) out.push("sales");
  return out;
}

export type DuesLine = { party: string; phone: string; amount: number; bills: number; days: number };
export type SalesLine = { days: number; revenue: number; invoices: number; collected: number; before: { revenue: number; invoices: number; collected: number }; top: { name: string; amount: number }[] };
export type DigestParts = { company: string; dues?: { after: number; lines: DuesLine[] }; sales?: SalesLine };

/** Customers with bills past their credit by at least `after` days: what is still open on those bills. */
export function overdueCustomers(db: StoneDB, after: number, now = new Date()): DuesLine[] {
  const out: DuesLine[] = [];
  for (const l of ledgers(db, "customer")) {
    let amount = 0, bills = 0, days = 0;
    for (const e of l.entries) {
      if (!e.due || !e.open || e.open < 1) continue;
      const late = daysSince(e.due, now);
      if (late <= 0 || late < after) continue;
      amount += e.open; bills++; days = Math.max(days, late);
    }
    if (amount >= 1) out.push({ party: l.party.company, phone: l.party.phone ?? "", amount: Math.round(amount), bills, days });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

/** Sales in the last `days` days (before GST), money received, and the same for the days before. */
export function salesSummary(db: StoneDB, days: number, now = new Date()): SalesLine {
  const end = now.getTime();
  const span = days * 864e5;
  const inRange = (iso: string, k: number) => { const t = new Date(iso).getTime(); return t > end - span * (k + 1) && t <= end - span * k; };
  const sales = db.sales.filter((s) => !isInternal(s));
  const pays = paymentsOf(db).filter((x) => x.dir === "in" && isMoney(x));
  const part = (k: number) => {
    const ss = sales.filter((s) => inRange(s.date, k));
    // Received, as on the dashboard: receipts recorded, plus invoices ticked "received" before ledgers existed.
    const ticked = sales.filter((s) => s.paid && s.paidOn && inRange(s.paidOn, k) && !receivedOn(db, s.id)).reduce((a, s) => a + saleTaxable(s), 0);
    return { revenue: Math.round(ss.reduce((a, s) => a + saleTaxable(s), 0)), invoices: ss.length, collected: Math.round(pays.filter((x) => inRange(x.date, k)).reduce((a, x) => a + x.amount, 0) + ticked) };
  };
  const by = new Map<string, number>();
  for (const s of sales.filter((x) => inRange(x.date, 0))) {
    const name = db.parties.find((p) => p.id === s.customerId)?.company ?? "Customer";
    by.set(name, (by.get(name) ?? 0) + saleTaxable(s));
  }
  const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, amount]) => ({ name, amount: Math.round(amount) }));
  return { days, ...part(0), before: part(1), top };
}

/** What goes in the email, worked out from the company's data. */
export function digestParts(db: StoneDB, r: Reminders | undefined, keys: ReminderKey[], now = new Date()): DigestParts {
  const dues = { ...DUES_DEFAULT, ...r?.dues };
  const sales = { ...SALES_DEFAULT, ...r?.sales };
  return {
    company: db.settings.company || "Your company",
    ...(keys.includes("dues") ? { dues: { after: dues.after, lines: overdueCustomers(db, dues.after, now).slice(0, 200) } } : {}),
    ...(keys.includes("sales") ? { sales: salesSummary(db, EVERY.find((e) => e.key === sales.every)!.days, now) } : {}),
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const change = (now: number, before: number) => (before > 0 ? `${now >= before ? "+" : "−"}${Math.abs(((now - before) / before) * 100).toFixed(0)}% vs the period before` : "");

/** The email itself: subject, plain text and HTML. Works from the parts alone, so the server can render what a pen drive sends. */
export function renderDigest(p: DigestParts, site = "https://www.sankhyaos.co.in") {
  const company = esc(p.company.slice(0, 160));
  const bits: string[] = [];
  const text: string[] = [`${p.company}: your Sankhya OS update`, ""];
  const subj: string[] = [];

  if (p.dues) {
    const L = p.dues.lines;
    const total = L.reduce((a, x) => a + x.amount, 0);
    const when = p.dues.after ? `${p.dues.after}+ days past credit` : "past their credit days";
    subj.push(L.length ? `${rs(total)} overdue from ${L.length} customer${L.length === 1 ? "" : "s"}` : "no overdue customers");
    text.push(`CUSTOMERS TO CALL (${when})`, ...(L.length ? L.map((x) => `- ${x.party}: ${rs(x.amount)}, ${x.bills} bill${x.bills === 1 ? "" : "s"}, ${x.days} days late${x.phone ? `, ${x.phone}` : ""}`) : ["Nobody is overdue. Nice."]), "");
    bits.push(`<h2 style="font-size:17px;margin:28px 0 4px">Customers to call</h2>
<p style="margin:0 0 12px;color:#57534e;font-size:14px">${L.length ? `${rs(total)} is overdue from ${L.length} customer${L.length === 1 ? "" : "s"}, ${when}.` : `Nobody is ${when}.`}</p>
${L.length ? `<table style="width:100%;border-collapse:collapse;font-size:14px">${L.slice(0, 50).map((x) => `<tr><td style="padding:9px 0;border-top:1px solid #e7e5e4"><b>${esc(x.party)}</b>${x.phone ? `<br><a href="tel:${esc(x.phone.replace(/\s/g, ""))}" style="color:#0d6b4e;text-decoration:none;font-size:13px">${esc(x.phone)}</a>` : ""}</td><td style="padding:9px 0;border-top:1px solid #e7e5e4;color:#57534e;font-size:13px">${x.bills} bill${x.bills === 1 ? "" : "s"}, ${x.days} days late</td><td style="padding:9px 0;border-top:1px solid #e7e5e4;text-align:right;font-weight:600;white-space:nowrap">${rs(x.amount)}</td></tr>`).join("")}</table>${L.length > 50 ? `<p style="font-size:13px;color:#78716c">And ${L.length - 50} more in Ledgers.</p>` : ""}` : ""}`);
  }

  if (p.sales) {
    const S = p.sales;
    const span = S.days === 7 ? "last 7 days" : S.days === 15 ? "last 15 days" : "last 30 days";
    subj.push(`${rs(S.revenue)} sales in the ${span}`);
    text.push(`SALES, ${span.toUpperCase()}`, `- Sales before GST: ${rs(S.revenue)} (${S.invoices} invoice${S.invoices === 1 ? "" : "s"}) ${change(S.revenue, S.before.revenue)}`, `- Received from customers: ${rs(S.collected)}`, ...S.top.map((t) => `- ${t.name}: ${rs(t.amount)}`), "");
    const row = (l: string, v: string, sub = "") => `<tr><td style="padding:9px 0;border-top:1px solid #e7e5e4;color:#57534e">${l}</td><td style="padding:9px 0;border-top:1px solid #e7e5e4;text-align:right"><b>${v}</b>${sub ? `<br><span style="font-size:12px;color:#78716c">${sub}</span>` : ""}</td></tr>`;
    bits.push(`<h2 style="font-size:17px;margin:28px 0 12px">Sales, ${span}</h2>
<table style="width:100%;border-collapse:collapse;font-size:14px">
${row("Sales before GST", rs(S.revenue), [`${n0(S.invoices)} invoice${S.invoices === 1 ? "" : "s"}`, change(S.revenue, S.before.revenue)].filter(Boolean).join(", "))}
${row("Received from customers", rs(S.collected), S.before.collected ? `${rs(S.before.collected)} in the period before` : "")}
${S.top.map((t, i) => row(i === 0 ? `Top customers<br><span style="color:#1c1917">${esc(t.name)}</span>` : esc(t.name), rs(t.amount))).join("")}
</table>`);
  }

  const subject = `${p.company.slice(0, 60)}: ${subj.join(", ") || "your update"}`;
  text.push(`Open Sankhya OS: ${site}/stone`, "", "You get this because email updates are on in Sankhya OS (Dashboard → Email updates). Switch them off there.");
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:560px;margin:0 auto;padding:32px 24px;color:#1c1917">
<div style="font-weight:700;font-size:16px">Sankhya OS</div>
<h1 style="font-size:22px;margin:22px 0 0;letter-spacing:-0.02em">${company}</h1>
${bits.join("\n")}
<p style="margin:28px 0 0"><a href="${site}/stone" style="display:inline-block;background:#0d6b4e;color:#fff;text-decoration:none;padding:11px 20px;border-radius:999px;font-weight:600;font-size:14px">Open Sankhya OS</a></p>
<p style="margin:24px 0 0;font-size:12px;color:#a8a29e">You get this because email updates are on in Sankhya OS (Dashboard, Email updates). Switch them off there.</p></div>`;
  return { subject, text: text.join("\n"), html };
}

/** Cleans what a pen drive sends before the server renders it. */
export function cleanParts(x: unknown): DigestParts | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const str = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
  const out: DigestParts = { company: str(o.company, 160) || "Your company" };
  const d = o.dues as { after?: unknown; lines?: unknown } | undefined;
  if (d && Array.isArray(d.lines)) out.dues = { after: num(d.after), lines: d.lines.slice(0, 200).map((l: Record<string, unknown>) => ({ party: str(l.party, 120), phone: str(l.phone, 30), amount: num(l.amount), bills: num(l.bills), days: num(l.days) })) };
  const s = o.sales as Record<string, unknown> | undefined;
  if (s && typeof s === "object") {
    const b = (s.before ?? {}) as Record<string, unknown>;
    out.sales = {
      days: [7, 15, 30].includes(num(s.days)) ? num(s.days) : 7, revenue: num(s.revenue), invoices: num(s.invoices), collected: num(s.collected),
      before: { revenue: num(b.revenue), invoices: num(b.invoices), collected: num(b.collected) },
      top: Array.isArray(s.top) ? s.top.slice(0, 3).map((t: Record<string, unknown>) => ({ name: str(t.name, 120), amount: num(t.amount) })) : [],
    };
  }
  return out.dues || out.sales ? out : null;
}
