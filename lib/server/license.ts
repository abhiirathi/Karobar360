// Server side of licensing: install records, code redemption and signed tokens for the pen drive edition.
import { createPrivateKey, randomInt, sign } from "node:crypto";
import { rpc } from "./db";
import { config } from "./config";
import { comboOfNotes, CODE_ALPHABET, PACK_OF_LETTER, legacyCode, packOfCode, prettyCode, refCode, stateOf, tokenBody, usable, type Edition, type LicenseInfo, type LicenseState, type Pack } from "@/lib/license";
import type { Me } from "@/lib/stone/perm";
import { DEMO_LOGIN, isDemo } from "@/lib/demo";
import { USAGE_SERVER_DAYS, addWebUsage, cleanUsage, mergeUsage, trimUsage, type UsageLog } from "@/lib/usage";

/** An install row as the database returns it. */
export type InstallRow = {
  id: string; kind: Edition; org_id: string | null; serial: string | null; company: string; email: string; phone: string; city: string; version: string; machine: string;
  ref_code: string | null; referred_by: string | null; trial_start: string; trial_ends: string; license_until: string | null; code_id: string | null;
  status: "active" | "revoked"; notes: string; first_seen: string; last_seen: string; usage?: unknown; usage_at?: string | null;
  code?: string | null; referrer?: { id: string; company: string; ref_code: string } | null; org_name?: string | null; referrals?: number; error?: string;
};

export const infoOf = (r: InstallRow): LicenseInfo => ({ id: r.id, kind: r.kind, serial: r.serial, company: r.company || r.org_name || "", trialEnds: r.trial_ends, until: r.license_until, status: r.status, refCode: r.ref_code, pack: packOfCode(r.code) });

/** The shared demo account never runs out, and has no referral code of its own to hand around. */
export const forDemo = (me: Me, info: LicenseInfo): LicenseInfo => (isDemo(me) ? { ...info, until: "2099-12-31T18:29:59.000Z", refCode: null } : info);
/** The demo account's row: the daily emails and WhatsApp summaries skip it, whatever a visitor typed in its settings. */
export const isDemoRow = (r: InstallRow) => (r.email ?? "").toLowerCase() === DEMO_LOGIN;

/** infoOf, with the package of the code in use looked up when the row carries only the code's id. */
export async function infoWithPack(r: InstallRow): Promise<LicenseInfo> {
  const info = infoOf(r);
  if (info.pack || !r.code_id || r.code) return info;
  try {
    const codes = await rpc<{ id: string; code: string }[]>("k_admin_codes", {});
    return { ...info, pack: packOfCode(codes?.find((c) => c.id === r.code_id)?.code) };
  } catch { return info; }
}

export async function touch(a: { kind: Edition; org?: string | null; serial?: string | null; company?: string; email?: string; phone?: string; version?: string; machine?: string; ref?: string }) {
  return rpc<InstallRow>("k_install_touch", {
    p_kind: a.kind, p_org: a.org ?? null, p_serial: a.serial ?? null, p_company: a.company ?? "", p_email: a.email ?? "", p_phone: a.phone ?? "", p_version: a.version ?? "", p_machine: a.machine ?? "", p_ref: refCode(a.ref ?? ""),
  });
}

/** Adds a drive's usage log to what the server already has. A database without k_install_usage_save only logs it. */
export async function saveUsage(row: InstallRow, incoming: UsageLog) {
  try {
    const merged = trimUsage(mergeUsage(cleanUsage(row.usage), incoming), USAGE_SERVER_DAYS);
    await rpc("k_install_usage_save", { p_id: row.id, p_usage: merged });
  } catch (e) { console.error("usage", e); }
}

/** Adds what one browser of a company account sent (lib/usage-web.ts). Throws when it could not be saved: the browser sends it again. */
export async function saveWebUsage(row: InstallRow, dev: string, incoming: UsageLog) {
  // Never write over a log we were not shown: a row without the usage column is looked up in full first.
  const full = "usage" in row ? row : (await rpc<InstallRow[]>("k_admin_installs", {})).find((r) => r.id === row.id);
  if (!full || (full !== row && !("usage" in full))) throw new Error("usage not readable");
  await rpc("k_install_usage_save", { p_id: row.id, p_usage: addWebUsage(full.usage, dev, incoming) });
}

/** Two requests from one account at once can race on the first insert; the second try finds the row. */
export async function touchSafe(a: Parameters<typeof touch>[0]) {
  try {
    const row = await touch(a);
    if (!row?.error) return row;
  } catch {}
  await new Promise((r) => setTimeout(r, 350));
  return touch(a);
}

/** The install row of a company account, read without changing it; created on the first visit. */
export async function accountRow(me: Me): Promise<InstallRow> {
  let row: InstallRow | null = null;
  try { row = await rpc<InstallRow | null>("k_install_peek", { p_org: me.orgId }); } catch { row = null; }
  // First visit (or a database without k_install_peek yet): create or read the row.
  if (!row) row = await touchSafe({ kind: "web", org: me.orgId, company: me.orgName, email: me.isOwner ? me.login : "" });
  if (!row || row.error) throw new Error(`licence ${row?.error ?? "missing"}`);
  return row;
}

/**
 * The licence of a company account, decided here with the server's clock. Every data request checks it,
 * so changing the computer's date, editing a reply or blocking the licence call does not open the app.
 * Throws when the licence cannot be read: callers refuse the request (fail closed).
 */
export async function accountLicense(me: Me): Promise<{ info: LicenseInfo; state: LicenseState; now: number; locked: boolean }> {
  const row = await accountRow(me);
  const info: LicenseInfo = forDemo(me, { ...infoOf(row), combo: comboOfNotes(row.notes) ?? (await config()).combo[row.id] ?? null });
  const now = Date.now();
  const state = stateOf(info, now);
  return { info, state, now, locked: !usable(state) };
}

export async function redeem(install: string, code: string) {
  const c = await config();
  const out = await rpc<InstallRow & { error?: string }>("k_code_redeem", { p_install: install, p_code: prettyCode(code), p_cashback_after: c.refCashbackAfter });
  // Codes made before Sankhya OS are stored as K360-…; one typed with SOS- or no prefix still finds them.
  if (out?.error === "bad_code") return rpc<InstallRow>("k_code_redeem", { p_install: install, p_code: legacyCode(code), p_cashback_after: c.refCashbackAfter });
  return out;
}

const DAY = 864e5;
/**
 * A code entered during the free trial starts its year when the trial ends, not on the day it is entered,
 * so paying early never loses trial days. Fixes up rows from a database still on the old k_code_redeem.
 */
export async function startAfterTrial(before: InstallRow, after: InstallRow) {
  if (after.error || !after.license_until) return after;
  const now = Date.now();
  const prevUntil = before.license_until ? Date.parse(before.license_until) : 0;
  const trialEnds = Date.parse(after.trial_ends || before.trial_ends) || 0;
  const until = Date.parse(after.license_until);
  const days = Math.round((until - Math.max(now, prevUntil)) / DAY);
  const want = Math.max(now, prevUntil, trialEnds) + days * DAY;
  if (days <= 0 || want <= until + 6e4) return after;
  try {
    const fixed = await rpc<InstallRow>("k_admin_install_save", { p_id: after.id, p_trial_ends: after.trial_ends, p_license_until: new Date(want).toISOString(), p_status: after.status, p_notes: after.notes ?? "", p_company: after.company, p_email: after.email, p_phone: after.phone });
    return fixed?.id ? fixed : after;
  } catch { return after; }
}

// ─── Attempts per key: activation codes cannot be guessed by trying thousands ───
const memHits = new Map<string, number[]>();
/** True when another attempt is allowed. Database-backed (k_rate_hit), with a per-server fallback. */
export async function allowAttempt(keys: string[], max = 5, windowSec = 900) {
  try {
    const r = await rpc<{ ok: boolean }>("k_rate_hit", { p_keys: keys, p_max: max, p_window: windowSec });
    if (r && typeof r.ok === "boolean") return r.ok;
  } catch {}
  const now = Date.now();
  const hits = keys.map((k) => (memHits.get(k) ?? []).filter((t) => t > now - windowSec * 1000));
  if (hits.some((h) => h.length >= max)) return false;
  keys.forEach((k, i) => memHits.set(k, [...hits[i], now]));
  return true;
}
export async function clearAttempts(keys: string[]) {
  keys.forEach((k) => memHits.delete(k));
  try { await rpc("k_rate_clear", { p_keys: keys }); } catch {}
}
export const clientIp = (req: Request) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
export const TOO_MANY = "Too many tries. Wait 15 minutes, then enter the code again.";

/** Signs a licence for one pen drive. The app checks it offline with the public key. */
export async function signInfo(info: LicenseInfo) {
  const c = await config();
  if (!c.licenseKey) throw new Error("license key not set");
  const key = createPrivateKey({ key: Buffer.from(c.licenseKey, "base64"), format: "der", type: "pkcs8" });
  const body = tokenBody({ ...info, iat: Date.now() });
  const sig = sign(null, Buffer.from(body), key).toString("base64url");
  return `${body}.${sig}`;
}

/** Activation codes. With a package: its letter first and 16 characters (SOS-SXXX-XXXX-XXXX-XXXX); without: 12, as before. */
export function makeCodes(n: number, pack?: Pack | null) {
  const out = new Set<string>();
  while (out.size < n) {
    let s = pack ? PACK_OF_LETTER(pack) : "";
    while (s.length < (pack ? 16 : 12)) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    out.add(prettyCode(s));
  }
  return [...out];
}

export const CODE_ERRORS: Record<string, string> = {
  bad_code: "That code is not valid. Check the letters and try again.",
  used: "That code has already been used on another account or pen drive.",
  already_yours: "That code is already active on this account.",
  revoked_code: "That code has been cancelled. Contact Sankhya OS.",
  revoked: "This licence has been stopped. Contact Sankhya OS.",
  no_install: "We could not find this install. Close and open Sankhya OS again.",
};

/** Admins are the emails in k_config.admins (comma-separated), or K360_ADMINS. */
export async function isAdmin(email: string | undefined | null) {
  if (!email) return false;
  const c = await config();
  return c.admins.includes(email.trim().toLowerCase());
}

/** CORS for the pen drive edition, which runs from the drive, not from this site. */
export const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
export const cors = (data: unknown, status = 200) => Response.json(data, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
