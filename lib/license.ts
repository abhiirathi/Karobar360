// Licence rules shared by every edition: the 14-day free trial, one-time activation codes and the yearly subscription.
//
// Web and the installed app: the server holds the licence of each company account and the app asks it on opening.
// Pen drive edition: the server signs a licence token for that pen drive's serial with Sankhya OS's private key.
// The app keeps the token on the drive and checks it with the public key below, so it works offline and a token
// cannot be edited or copied to another pen drive. Only the server can make one.

import * as ed from "@noble/ed25519";
import { sha512 } from "@noble/hashes/sha512";

ed.etc.sha512Sync = (...m) => sha512(ed.etc.concatBytes(...m));

/** Sankhya OS licence signing key, public half. The private half is server-only (k_config.license_key). */
export const LICENSE_PUBLIC_KEY = "tbKVAAWLsc8NtXObGlZ/o6V/6yJie3gbjjksXx8OB9g=";
export const TRIAL_DAYS = 14;

export type Edition = "web" | "app" | "pendrive" | "desktop";

/** What the server says about one install, and what a signed token carries. */
export interface LicenseInfo {
  id: string; // install id
  kind: Edition;
  serial?: string | null;
  company: string;
  trialEnds: string; // ISO
  until?: string | null; // paid subscription end, ISO
  status: "active" | "revoked";
  refCode?: string | null;
  pack?: Pack | null; // package of the code in use (pen drive edition); none = Platinum
  combo?: string | null; // web account: Combo version (web + pen drive in sync) until this day, YYYY-MM-DD
  iat?: number; // token issued at, ms
}

/**
 * Pen drive packages, by how many firms and which types of business (mine, manufacturing, distribution).
 * The package travels inside the activation code: SOS-S… Silver, SOS-G… Gold, SOS-P… Platinum (four groups).
 * Codes of three groups were made before packages and, like the free trial, count as Platinum.
 */
export type Pack = "silver" | "gold" | "platinum";

/** Combo version: the web account and a pen drive kept in sync. Switched on per web account in /admin, until a day (India time, end of day). */
/**
 * Where the Combo date is kept: a line "Combo until: YYYY-MM-DD" in the web account's /admin notes, saved with the
 * account row itself (like a pen drive's "Admin password:" line), so it is read with the licence every time.
 */
const COMBO_LINE = /^Combo until: (\d{4}-\d{2}-\d{2})[ \t]*$/m;
export const comboOfNotes = (notes?: string | null) => COMBO_LINE.exec(notes ?? "")?.[1] ?? null;
export const notesWithoutCombo = (notes?: string | null) => (notes ?? "").replace(/^Combo until: .*(\r?\n)?/m, "").trim();
export const notesWithCombo = (notes: string, until: string) => { const rest = notesWithoutCombo(notes); return until ? `Combo until: ${until}${rest ? `\n${rest}` : ""}` : rest; };
export const comboOn = (until?: string | null, now = Date.now()) => !!until && /^\d{4}-\d{2}-\d{2}$/.test(until) && now <= Date.parse(`${until}T23:59:59+05:30`);
/** `price`: ₹ for one year, shown on the pricing page. Platinum has no firm limit (Infinity). */
export const PACKS: Record<Pack, { label: string; firms: number; types: number; price: number; about: string }> = {
  silver: { label: "Silver", firms: 2, types: 1, price: 25000, about: "Up to 2 firms of the same type, e.g. 2 distribution units" },
  gold: { label: "Gold", firms: 4, types: 2, price: 40000, about: "Up to 4 firms, at most 2 types of business" },
  platinum: { label: "Platinum", firms: Infinity, types: 3, price: 60000, about: "Unlimited firms, any mix of mine, manufacturing and distribution" },
};
const PACK_LETTER: Record<string, Pack> = { S: "silver", G: "gold", P: "platinum" };
export const PACK_OF_LETTER = (p: Pack) => (p === "silver" ? "S" : p === "gold" ? "G" : "P");
/** The package a code opens, from its first letter; null for a code made before packages. */
export function packOfCode(code?: string | null): Pack | null {
  const n = normCode(code ?? "");
  return n.length === 16 ? PACK_LETTER[n[0]] ?? null : null;
}
/** The package in force: the code's, else Platinum (trial, or a code made before packages). */
export const packOf = (info?: LicenseInfo | null): Pack => info?.pack ?? "platinum";

export type LicenseState = { phase: "trial" | "paid" | "expired" | "revoked"; daysLeft: number; ends: string; info: LicenseInfo };

const DAY = 864e5;

/** Where an install stands today. Paid time counts from the code; the trial runs alongside until it ends. */
export function stateOf(info: LicenseInfo, now = Date.now()): LicenseState {
  if (info.status === "revoked") return { phase: "revoked", daysLeft: 0, ends: info.until ?? info.trialEnds, info };
  const until = info.until ? Date.parse(info.until) : 0;
  const trial = Date.parse(info.trialEnds);
  if (until > now) return { phase: "paid", daysLeft: Math.ceil((until - now) / DAY), ends: info.until!, info };
  if (trial > now) return { phase: "trial", daysLeft: Math.ceil((trial - now) / DAY), ends: info.trialEnds, info };
  return { phase: "expired", daysLeft: 0, ends: until > trial ? info.until! : info.trialEnds, info };
}

export const usable = (s: LicenseState) => s.phase === "trial" || s.phase === "paid";

// ─── Signed tokens (pen drive edition) ───

const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
export const tokenBody = (info: LicenseInfo) => b64u(new TextEncoder().encode(JSON.stringify(info)));

/** Checks a token's signature and that it belongs to this serial. Returns its licence, or null. */
export function verifyToken(token: string, serial: string): LicenseInfo | null {
  try {
    const [body, sig] = token.trim().split(".");
    if (!body || !sig) return null;
    const pub = Uint8Array.from(atob(LICENSE_PUBLIC_KEY), (c) => c.charCodeAt(0));
    if (!ed.verify(unb64u(sig), new TextEncoder().encode(body), pub)) return null;
    const info = JSON.parse(new TextDecoder().decode(unb64u(body))) as LicenseInfo;
    if (!info.serial || info.serial !== serial) return null;
    return info;
  } catch {
    return null;
  }
}

/** Activation codes look like SOS-XXXX-XXXX-XXXX (no 0/O, 1/I/L). Codes made before Sankhya OS start with K360- and still work. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
// The code itself never has an O, so "SOS" in front is always the prefix, never part of the code.
export const normCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(K360|SOS)/, "");
export const prettyCode = (s: string) => { const n = normCode(s); return n ? `SOS-${n.match(/.{1,4}/g)!.join("-")}` : ""; };
/** The same code as it was written before Sankhya OS (K360-…), to find codes made back then. */
/** A referral code in today's form: SOS-XXXXXX. One typed as K360-XXXXXX, or without the dash, gives the same code. */
export const refCode = (s: string) => { const t = String(s ?? "").trim().toUpperCase().replace(/\s/g, ""); const m = t.match(/^(?:K360|SOS)-?([A-Z0-9]{6})$/); return m ? `SOS-${m[1]}` : t; };
export const legacyCode = (s: string) => { const n = normCode(s); return n ? `K360-${n.match(/.{1,4}/g)!.join("-")}` : ""; };

/** Referral codes: SOS-XXXXXX (made before 5 Dec 2026: K360-XXXXXX). Picked up from ?ref= on any page and kept until the account or pen drive registers. */
export const REF_KEY = "k360-ref";
export function rememberRef() {
  try {
    const r = new URLSearchParams(window.location.search).get("ref");
    if (r && /^(K360|SOS)-[A-Z0-9]{6}$/i.test(r.trim())) localStorage.setItem(REF_KEY, refCode(r));
  } catch {}
}
export const savedRef = () => { try { return localStorage.getItem(REF_KEY) ?? ""; } catch { return ""; } };
