// Server side of licensing: install records, code redemption and signed tokens for the pen drive edition.
import { createPrivateKey, randomInt, sign } from "node:crypto";
import { rpc } from "./db";
import { config } from "./config";
import { CODE_ALPHABET, prettyCode, tokenBody, type Edition, type LicenseInfo } from "@/lib/license";

/** An install row as the database returns it. */
export type InstallRow = {
  id: string; kind: Edition; org_id: string | null; serial: string | null; company: string; email: string; phone: string; city: string; version: string; machine: string;
  ref_code: string | null; referred_by: string | null; trial_start: string; trial_ends: string; license_until: string | null; code_id: string | null;
  status: "active" | "revoked"; notes: string; first_seen: string; last_seen: string;
  code?: string | null; referrer?: { id: string; company: string; ref_code: string } | null; org_name?: string | null; referrals?: number; error?: string;
};

export const infoOf = (r: InstallRow): LicenseInfo => ({ id: r.id, kind: r.kind, serial: r.serial, company: r.company || r.org_name || "", trialEnds: r.trial_ends, until: r.license_until, status: r.status, refCode: r.ref_code });

export async function touch(a: { kind: Edition; org?: string | null; serial?: string | null; company?: string; email?: string; phone?: string; version?: string; machine?: string; ref?: string }) {
  return rpc<InstallRow>("k_install_touch", {
    p_kind: a.kind, p_org: a.org ?? null, p_serial: a.serial ?? null, p_company: a.company ?? "", p_email: a.email ?? "", p_phone: a.phone ?? "", p_version: a.version ?? "", p_machine: a.machine ?? "", p_ref: a.ref ?? "",
  });
}

export async function redeem(install: string, code: string) {
  const c = await config();
  return rpc<InstallRow>("k_code_redeem", { p_install: install, p_code: prettyCode(code), p_cashback_after: c.refCashbackAfter });
}

/** Signs a licence for one pen drive. The app checks it offline with the public key. */
export async function signInfo(info: LicenseInfo) {
  const c = await config();
  if (!c.licenseKey) throw new Error("license key not set");
  const key = createPrivateKey({ key: Buffer.from(c.licenseKey, "base64"), format: "der", type: "pkcs8" });
  const body = tokenBody({ ...info, iat: Date.now() });
  const sig = sign(null, Buffer.from(body), key).toString("base64url");
  return `${body}.${sig}`;
}

export function makeCodes(n: number) {
  const out = new Set<string>();
  while (out.size < n) { let s = ""; for (let i = 0; i < 12; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]; out.add(prettyCode(s)); }
  return [...out];
}

export const CODE_ERRORS: Record<string, string> = {
  bad_code: "That code is not valid. Check the letters and try again.",
  used: "That code has already been used on another account or pen drive.",
  already_yours: "That code is already active on this account.",
  revoked_code: "That code has been cancelled. Contact Karobar360.",
  revoked: "This licence has been stopped. Contact Karobar360.",
  no_install: "We could not find this install. Close and open Karobar360 again.",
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
