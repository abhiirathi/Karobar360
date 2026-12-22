// Sends the owner's 8 pm summary on WhatsApp through the WhatsApp Business Cloud API (Meta).
// Needs, on Vercel: WHATSAPP_TOKEN (a permanent system-user token), WHATSAPP_PHONE_ID (the sending number's id) and an
// approved template, WHATSAPP_TEMPLATE (default "sankhya_daily_summary") in English (en) and Hindi (hi), whose body has
// three variables: {{1}} company, {{2}} date, {{3}} the day's figures. See docs/WHATSAPP.md.
// Until those are set nothing is sent, and the app says so.
import { rpc } from "./db";
import { isDemoRow, type InstallRow } from "./license";
import { DEFAULT_SETTINGS } from "@/lib/stone/seed";
import { WA_DEFAULT, buildInsights, waNumber, type InsightParts, type WhatsAppSettings } from "@/lib/stone/whatsapp";
import type { StoneDB } from "@/lib/stone/types";
import type { LeadAlert } from "@/lib/market/alert";

type Stored = Record<string, { data: unknown; version: number; at: string }>;
const SECTIONS = ["settings", "parties", "sales", "payments", "blocks", "jobs", "lots"];
const GRAPH = "https://graph.facebook.com/v21.0";

export const waReady = () => !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);

// Template variables cannot hold line breaks, tabs or long runs of spaces.
const param = (s: string, max = 1000) => s.replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, max);

/** Sends one approved template with its variables. Until Meta is set up nothing is sent, and the answer says so. */
async function sendTemplate(to: string, name: string, lang: string | undefined, vars: string[]): Promise<{ ok: boolean; reason?: string }> {
  const number = waNumber(to);
  if (!number) return { ok: false, reason: "bad_number" };
  if (!waReady()) return { ok: false, reason: "not_configured" };
  const body = {
    messaging_product: "whatsapp", to: number, type: "template",
    template: { name, language: { code: lang === "hi" ? "hi" : "en" }, components: [{ type: "body", parameters: vars.map((text) => ({ type: "text", text: text || "-" })) }] },
  };
  try {
    const r = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
    });
    if (r.ok) return { ok: true };
    const j = (await r.json().catch(() => ({}))) as { error?: { message?: string; code?: number } };
    console.error("whatsapp", name, r.status, j.error?.code, j.error?.message);
    return { ok: false, reason: j.error?.message ?? `http_${r.status}` };
  } catch (e) {
    console.error("whatsapp", name, e);
    return { ok: false, reason: "network" };
  }
}

export const sendInsights = (to: string, p: InsightParts) =>
  sendTemplate(to, process.env.WHATSAPP_TEMPLATE || "sankhya_daily_summary", p.lang, [param(p.company, 80), param(p.date, 40), param(p.lines.map((l) => l.text).join("  •  "))]);

/**
 * A marketplace enquiry or visit, to the company's own WhatsApp: template WHATSAPP_LEAD_TEMPLATE (default
 * "sankhya_new_enquiry"): {{1}} company, {{2}} buyer, {{3}} what they want, {{4}} their number.
 */
export const sendLeadAlert = (to: string, p: LeadAlert) =>
  sendTemplate(to, process.env.WHATSAPP_LEAD_TEMPLATE || "sankhya_new_enquiry", p.lang, [param(p.company, 80), param(p.buyer, 120), param(p.wants, 500), param(p.phone, 30)]);

/** The parts of a company's data the summary needs, shaped like the app's own. */
export async function insightData(org: string, orgName = ""): Promise<StoneDB> {
  const s = await rpc<Stored>("k_data_get", { p_org: org, p_sections: SECTIONS });
  const arr = (k: string) => (Array.isArray(s?.[k]?.data) ? (s[k].data as never[]) : []);
  return {
    v: 1,
    settings: { ...DEFAULT_SETTINGS, ownMines: [], ...((s?.settings?.data as object) ?? { company: orgName }) },
    parties: arr("parties"), blocks: arr("blocks"), mineCosts: [], jobs: arr("jobs"), lots: arr("lots"), damages: [], shipments: [], sales: arr("sales"),
    jobwork: [], payments: arr("payments"), labour: [], counts: [],
  } as unknown as StoneDB;
}

export const waOf = (db: StoneDB): WhatsAppSettings => ({ ...WA_DEFAULT, ...db.settings.whatsapp });

export async function sendForOrg(org: string, orgName = "") {
  const db = await insightData(org, orgName);
  const w = waOf(db);
  if (!waNumber(w.number)) return { ok: false, reason: "no_number" };
  return sendInsights(w.number, buildInsights(db, w.insights, w.lang));
}

const live = (r: InstallRow, now: number) => r.status === "active" && Math.max(Date.parse(r.trial_ends) || 0, Date.parse(r.license_until ?? "") || 0) >= now;

/** 8 pm: every website or app company that switched the WhatsApp summary on. */
export async function runWhatsAppDaily(now = new Date()) {
  if (!waReady()) return { ok: false, reason: "not_configured" };
  const rows = await rpc<InstallRow[]>("k_admin_installs", {});
  const orgs = new Map<string, string>();
  for (const r of rows) if (r.org_id && (r.kind === "web" || r.kind === "app") && !isDemoRow(r) && live(r, now.getTime())) orgs.set(r.org_id, r.org_name || r.company);
  let sent = 0, skipped = 0, failed = 0;
  for (const [org, name] of orgs) {
    try {
      const s = await rpc<Stored>("k_data_get", { p_org: org, p_sections: ["settings"] });
      const w = (s?.settings?.data as { whatsapp?: WhatsAppSettings } | undefined)?.whatsapp;
      if (!w?.on || !waNumber(w.number) || !w.insights?.length) { skipped++; continue; }
      const r = await sendForOrg(org, name);
      if (r.ok) sent++; else failed++;
    } catch (e) {
      console.error("whatsapp daily", org, e);
      failed++;
    }
  }
  return { ok: true, companies: orgs.size, sent, skipped, failed };
}
