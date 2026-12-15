// WhatsApp for the owner and for customers.
// - Owner: a summary of the day at 8 pm on WhatsApp, with the insights the owner picks (sales, money received, dues,
//   stock, production, purchases, quarry, alerts), in English or Hindi. The website/app is sent by the server
//   (app/api/cron/whatsapp); the pen drive sends its own when it is open and online after 8 pm.
// - Customers: an invoice or a payment reminder, sent from the business's own WhatsApp (a wa.me link with the message
//   written out), so it comes from a number the customer knows.
// Pure: used by the browser, the pen drive and the server alike.
import { isInternal, lakhAlways as lakh, n0, rsAlways as rs, saleTaxable, weightCheck } from "./calc";
import { isMoney, openBills, paymentsOf } from "./ledger";
import { overdueCustomers, todayIST } from "./reminders";
import { isDirectBlock } from "./directblock";
import type { Party, Sale, StoneDB } from "./types";

export type InsightKey = "sales" | "collected" | "dues" | "stock" | "production" | "purchases" | "quarry" | "alerts";
export type WaLang = "en" | "hi";
export type WhatsAppSettings = {
  on: boolean;
  /** The owner's WhatsApp number, 10 digits (India) or with the country code. */
  number: string;
  insights: InsightKey[];
  lang?: WaLang;
  /** Pen drive only: the day (yyyy-mm-dd) the summary was last sent. */
  sent?: string;
};

export const INSIGHTS: { key: InsightKey; label: string; hint: string }[] = [
  { key: "sales", label: "Sales", hint: "Invoices made today and the month so far, before GST" },
  { key: "collected", label: "Money received and paid", hint: "Receipts from customers and payments made today" },
  { key: "dues", label: "Customers to call", hint: "Who is past their credit days, and how much" },
  { key: "stock", label: "Slab stock", hint: "Sq ft available to sell, and lots in stock" },
  { key: "production", label: "Production", hint: "Blocks loaded on the saw and sq ft that came off today" },
  { key: "purchases", label: "Blocks received", hint: "Blocks bought or imported that arrived today" },
  { key: "quarry", label: "Quarry", hint: "Blocks extracted at your own mines today" },
  { key: "alerts", label: "Things to check", hint: "Blocks without e-Rawanna, and blocks short in weight at the gate" },
];
export const WA_DEFAULT: WhatsAppSettings = { on: false, number: "", insights: ["sales", "collected", "dues", "stock"], lang: "en" };
/** 8 pm, India time. */
export const WA_HOUR = 20;

/** Digits only, with India's 91 added to a 10-digit mobile number. Empty when it cannot be a WhatsApp number. */
export function waNumber(raw: string | undefined | null) {
  let d = (raw ?? "").replace(/\D/g, "");
  if (d.startsWith("0")) d = d.replace(/^0+/, "");
  if (d.length === 10 && /^[6-9]/.test(d)) d = `91${d}`;
  return d.length >= 11 && d.length <= 15 ? d : "";
}

export type InsightLine = { key: InsightKey; text: string };
export type InsightParts = { company: string; date: string; lang: WaLang; lines: InsightLine[] };

const T = {
  en: {
    sales: (n: number, v: number, m: number) => n ? `Sales: ${lakh(v)} from ${n} invoice${n === 1 ? "" : "s"} today · ${lakh(m)} this month` : `Sales: no invoice today · ${lakh(m)} this month`,
    collected: (i: number, o: number) => `Money: ${rs(i)} received · ${rs(o)} paid today`,
    dues: (n: number, v: number, top: string) => n ? `To collect: ${lakh(v)} overdue from ${n} customer${n === 1 ? "" : "s"}${top ? `, most from ${top}` : ""}` : "To collect: no customer is past their credit days",
    stock: (sq: number, lots: number) => `Slab stock: ${n0(sq)} sq ft in ${lots} lot${lots === 1 ? "" : "s"}`,
    production: (loaded: number, sq: number, slabs: number) => `Production: ${loaded} block${loaded === 1 ? "" : "s"} loaded · ${n0(sq)} sq ft (${slabs} slabs) off the saw today`,
    purchases: (n: number, t: number) => n ? `Blocks received: ${n} today, ${t.toFixed(1)} t` : "Blocks received: none today",
    quarry: (n: number, t: number) => n ? `Quarry: ${n} block${n === 1 ? "" : "s"} extracted today, ${t.toFixed(1)} t` : "Quarry: no block extracted today",
    alerts: (raw: number, short: number) => raw || short ? `Check: ${raw ? `${raw} block${raw === 1 ? "" : "s"} without e-Rawanna` : ""}${raw && short ? " · " : ""}${short ? `${short} short in weight` : ""}` : "Check: nothing pending",
    title: (c: string, d: string) => `${c} · ${d}`,
    foot: "Sent by Sankhya OS at 8 pm. Change what you get in the app: Dashboard → WhatsApp.",
  },
  hi: {
    sales: (n: number, v: number, m: number) => n ? `बिक्री: आज ${n} इनवॉइस से ${lakh(v)} · इस महीने ${lakh(m)}` : `बिक्री: आज कोई इनवॉइस नहीं · इस महीने ${lakh(m)}`,
    collected: (i: number, o: number) => `पैसा: आज ${rs(i)} मिले · ${rs(o)} दिए`,
    dues: (n: number, v: number, top: string) => n ? `वसूली: ${n} ग्राहकों से ${lakh(v)} बकाया${top ? `, सबसे ज़्यादा ${top}` : ""}` : "वसूली: किसी ग्राहक की उधारी की मियाद पार नहीं हुई",
    stock: (sq: number, lots: number) => `स्लैब स्टॉक: ${lots} लॉट में ${n0(sq)} स्क्वेयर फीट`,
    production: (loaded: number, sq: number, slabs: number) => `उत्पादन: आज ${loaded} ब्लॉक कटाई पर चढ़े · ${n0(sq)} स्क्वेयर फीट (${slabs} स्लैब) निकले`,
    purchases: (n: number, t: number) => n ? `ब्लॉक आए: आज ${n}, ${t.toFixed(1)} टन` : "ब्लॉक आए: आज कोई नहीं",
    quarry: (n: number, t: number) => n ? `खदान: आज ${n} ब्लॉक निकले, ${t.toFixed(1)} टन` : "खदान: आज कोई ब्लॉक नहीं निकला",
    alerts: (raw: number, short: number) => raw || short ? `ध्यान दें: ${raw ? `${raw} ब्लॉक का ई-रवन्ना नहीं` : ""}${raw && short ? " · " : ""}${short ? `${short} ब्लॉक वज़न में कम` : ""}` : "ध्यान दें: कुछ बाकी नहीं",
    title: (c: string, d: string) => `${c} · ${d}`,
    foot: "Sankhya OS से रात 8 बजे भेजा गया। क्या मिले, यह ऐप में बदलें: डैशबोर्ड → WhatsApp।",
  },
};

const dateLabel = (iso: string, lang: WaLang) => new Date(`${iso}T12:00:00`).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { weekday: "short", day: "numeric", month: "short" });

/** The day's figures for the insights picked. */
export function buildInsights(db: StoneDB, keys: InsightKey[], lang: WaLang = "en", now = new Date()): InsightParts {
  const t = T[lang];
  const today = todayIST(now);
  const month = today.slice(0, 7);
  const lines: InsightLine[] = [];
  const sales = db.sales.filter((s) => !isInternal(s));
  for (const key of INSIGHTS.map((i) => i.key).filter((k) => keys.includes(k))) {
    if (key === "sales") {
      const td = sales.filter((s) => s.date === today);
      lines.push({ key, text: t.sales(td.length, td.reduce((a, s) => a + saleTaxable(s), 0), sales.filter((s) => s.date.startsWith(month)).reduce((a, s) => a + saleTaxable(s), 0)) });
    } else if (key === "collected") {
      const pays = paymentsOf(db).filter((x) => x.date === today && isMoney(x));
      lines.push({ key, text: t.collected(pays.filter((x) => x.dir === "in").reduce((a, x) => a + x.amount, 0), pays.filter((x) => x.dir === "out").reduce((a, x) => a + x.amount, 0)) });
    } else if (key === "dues") {
      const L = overdueCustomers(db, 0, now);
      lines.push({ key, text: t.dues(L.length, L.reduce((a, x) => a + x.amount, 0), L[0] ? `${L[0].party} (${lakh(L[0].amount)})` : "") });
    } else if (key === "stock") {
      const lots = db.lots.filter((l) => (l.available ?? 0) > 0);
      lines.push({ key, text: t.stock(lots.reduce((a, l) => a + l.available, 0), lots.length) });
    } else if (key === "production") {
      const loaded = db.jobs.filter((j) => j.startedOn === today).length;
      const done = db.jobs.filter((j) => j.finishedOn === today);
      lines.push({ key, text: t.production(loaded, done.reduce((a, j) => a + (j.sqft || 0), 0), done.reduce((a, j) => a + (j.slabs || 0), 0)) });
    } else if (key === "purchases") {
      const b = db.blocks.filter((x) => x.source !== "own_mine" && !isDirectBlock(x) && x.date === today);
      lines.push({ key, text: t.purchases(b.length, b.reduce((a, x) => a + (x.tonnes || x.billedTonnes || 0), 0)) });
    } else if (key === "quarry") {
      const b = db.blocks.filter((x) => x.source === "own_mine" && x.date === today);
      lines.push({ key, text: t.quarry(b.length, b.reduce((a, x) => a + (x.tonnes || x.billedTonnes || 0), 0)) });
    } else if (key === "alerts") {
      const recent = (d: string) => d >= todayIST(new Date(now.getTime() - 60 * 864e5));
      const raw = db.blocks.filter((b) => b.source === "purchase" && !isDirectBlock(b) && recent(b.date) && !b.eRawanna?.trim()).length;
      const short = db.blocks.filter((b) => recent(b.date) && weightCheck(b)?.flag === "short").length;
      lines.push({ key, text: t.alerts(raw, short) });
    }
  }
  return { company: db.settings.company || "Your company", date: dateLabel(today, lang), lang, lines };
}

/** The message as the owner reads it (preview, and the text sent when a template is not needed). */
export function renderInsights(p: InsightParts) {
  return [`*${T[p.lang].title(p.company, p.date)}*`, "", ...p.lines.map((l) => `• ${l.text}`), "", `_${T[p.lang].foot}_`].join("\n");
}

/** Checks parts sent by a pen drive before the server passes them on. */
export function cleanInsights(v: unknown): InsightParts | null {
  if (!v || typeof v !== "object") return null;
  const p = v as Partial<InsightParts>;
  if (typeof p.company !== "string" || typeof p.date !== "string" || !Array.isArray(p.lines)) return null;
  const keys = new Set(INSIGHTS.map((i) => i.key));
  const lines = p.lines.filter((l): l is InsightLine => !!l && keys.has((l as InsightLine).key) && typeof (l as InsightLine).text === "string").slice(0, 8).map((l) => ({ key: l.key, text: l.text.replace(/\s+/g, " ").slice(0, 220) }));
  if (!lines.length) return null;
  return { company: p.company.slice(0, 80), date: p.date.slice(0, 40), lang: p.lang === "hi" ? "hi" : "en", lines };
}

// ─── Messages to customers, from the business's own WhatsApp ───

export const waLink = (number: string, text: string) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
export const partyNumber = (p?: Party) => waNumber(p?.whatsapp) || waNumber(p?.phone);

export function invoiceMessage(db: StoneDB, s: Sale, total: number, lang: WaLang = "en") {
  const S = db.settings;
  const p = db.parties.find((x) => x.id === s.customerId);
  const lines = s.lines.map((l) => {
    const lot = db.lots.find((x) => x.id === l.lotId);
    const blk = l.blockId ? db.blocks.find((x) => x.id === l.blockId) : undefined;
    return lot ? `${lot.variety} ${lot.lotNo} (${n0(l.sqft)} sq ft)` : blk ? `${blk.variety} block ${blk.no}` : "";
  }).filter(Boolean).slice(0, 4).join(", ");
  const due = p?.creditDays ? new Date(new Date(s.date).getTime() + p.creditDays * 864e5).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";
  if (lang === "hi") return [`नमस्ते ${p?.name || p?.company || ""},`, "", `${S.company} की ओर से इनवॉइस *${s.invoiceNo}*, दिनांक ${new Date(s.date).toLocaleDateString("en-IN")}।`, lines ? `माल: ${lines}` : "", `कुल: *${rs(total)}*${due ? ` · भुगतान ${due} तक` : ""}`, "", "इनवॉइस की PDF साथ में है। धन्यवाद!"].filter((x, i, a) => x || a[i - 1]).join("\n");
  return [`Hello ${p?.name || p?.company || ""},`, "", `Invoice *${s.invoiceNo}* dated ${new Date(s.date).toLocaleDateString("en-IN")} from ${S.company}.`, lines ? `For: ${lines}` : "", `Total: *${rs(total)}*${due ? ` · due by ${due}` : ""}`, "", "The invoice PDF is attached. Thank you for your business!"].filter((x, i, a) => x || a[i - 1]).join("\n");
}

export function reminderMessage(db: StoneDB, p: Party, lang: WaLang = "en") {
  const bills = openBills(db, p, "customer");
  const total = bills.reduce((a, e) => a + (e.open ?? 0), 0);
  const list = bills.slice(0, 8).map((e) => `• ${e.doc} (${new Date(e.date).toLocaleDateString("en-IN")}): ${rs(e.open ?? 0)}`).join("\n");
  const S = db.settings;
  if (lang === "hi") return [`नमस्ते ${p.name || p.company},`, "", `${S.company} के साथ आपका *${rs(total)}* बकाया है:`, list, bills.length > 8 ? `…और ${bills.length - 8} बिल` : "", "", "कृपया जल्द भुगतान करें। भुगतान हो चुका हो तो यह संदेश अनदेखा करें। धन्यवाद!"].filter((x, i, a) => x || a[i - 1]).join("\n");
  return [`Hello ${p.name || p.company},`, "", `A friendly reminder that *${rs(total)}* is due to ${S.company}:`, list, bills.length > 8 ? `…and ${bills.length - 8} more bills` : "", "", "Please arrange the payment at the earliest. If you have already paid, please ignore this. Thank you!"].filter((x, i, a) => x || a[i - 1]).join("\n");
}
