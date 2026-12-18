// Email updates from the server: reads a company's data, works out the update (lib/stone/reminders.ts) and emails
// the owner. Used by the daily job (app/api/cron/reminders) and by "Send me one now" (app/api/stone/remind).
import * as Sentry from "@sentry/nextjs";
import { rpc } from "./db";
import { sendUpdate } from "./mail";
import { isDemoRow, type InstallRow } from "./license";
import type { Me } from "@/lib/stone/perm";
import { DEFAULT_SETTINGS } from "@/lib/stone/seed";
import { digestParts, dueToday, renderDigest, todayIST, type ReminderKey } from "@/lib/stone/reminders";
import type { StoneDB } from "@/lib/stone/types";

type Stored = Record<string, { data: unknown; version: number; at: string }>;
const SECTIONS = ["settings", "parties", "sales", "jobwork", "payments"];

/** The parts of a company's data the updates need, shaped like the app's own. */
export async function companyData(org: string, orgName = ""): Promise<StoneDB> {
  const s = await rpc<Stored>("k_data_get", { p_org: org, p_sections: SECTIONS });
  const arr = (k: string) => (Array.isArray(s?.[k]?.data) ? (s[k].data as never[]) : []);
  return {
    v: 1,
    settings: { ...DEFAULT_SETTINGS, ownMines: [], ...((s?.settings?.data as object) ?? { company: orgName }) },
    parties: arr("parties"), blocks: [], mineCosts: [], jobs: [], lots: [], damages: [], shipments: [], sales: arr("sales"),
    jobwork: arr("jobwork"), payments: arr("payments"), labour: [], counts: [],
  } as unknown as StoneDB;
}

export async function ownerEmail(org: string) {
  const users = await rpc<Me[]>("k_users_list", { p_org: org });
  return users.find((u) => u.isOwner && u.login.includes("@"))?.login ?? "";
}

export async function sendFor(org: string, keys: ReminderKey[], to?: string, orgName = "") {
  const db = await companyData(org, orgName);
  const email = to || (await ownerEmail(org));
  if (!email) return { ok: false, reason: "no_email", to: "" };
  const m = renderDigest(digestParts(db, db.settings.reminders, keys));
  return { ...(await sendUpdate(email, m)), to: email };
}

const live = (r: InstallRow, now: number) => r.status === "active" && Math.max(Date.parse(r.trial_ends) || 0, Date.parse(r.license_until ?? "") || 0) >= now;

/** The daily job: every website or app company whose updates fall due today. */
export async function runDaily(now = new Date()) {
  const today = todayIST(now);
  const rows = await rpc<InstallRow[]>("k_admin_installs", {});
  const orgs = new Map<string, string>();
  for (const r of rows) if (r.org_id && (r.kind === "web" || r.kind === "app") && !isDemoRow(r) && live(r, now.getTime())) orgs.set(r.org_id, r.org_name || r.company);
  let sent = 0, skipped = 0, failed = 0;
  for (const [org, name] of orgs) {
    try {
      const s = await rpc<Stored>("k_data_get", { p_org: org, p_sections: ["settings"] });
      const keys = dueToday((s?.settings?.data as { reminders?: Parameters<typeof dueToday>[0] } | undefined)?.reminders, today);
      if (!keys.length) { skipped++; continue; }
      const r = await sendFor(org, keys, undefined, name);
      if (r.ok) sent++; else failed++;
    } catch (e) {
      console.error("reminders", org, e);
      Sentry.captureException(e, { tags: { job: "email-updates" } });
      failed++;
    }
  }
  return { today, companies: orgs.size, sent, skipped, failed };
}
