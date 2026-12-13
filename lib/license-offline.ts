// Licence for the pen drive edition. Runs on the customer's laptop from the pen drive, mostly without internet.
//
// - The drive is identified by its serial number, which the desktop shell reads from Windows and passes in
//   (window.k360Desktop.serial). In a plain browser a random id stands in, so the flow can be tried on the web.
// - First run with internet: the drive registers (company, email, phone), the 14-day trial starts on the server,
//   and the server returns a licence token signed for this serial. Without internet the trial starts on the laptop.
// - The token is checked offline with the public key in lib/license.ts: it cannot be edited, and it is refused on
//   any other drive. Whenever the drive is online it refreshes the token, picking up renewals or a revocation.
// - Setting the laptop clock back does not extend anything: the latest time seen is kept, and a clock earlier
//   than that by more than a day locks until the drive goes online.

import { TRIAL_DAYS, verifyToken, type LicenseInfo } from "./license";
import type { Rules } from "@/components/stone/License";
import { offlineAuth } from "./offline-auth";
import { K360_API } from "./contact";
import { usageLog } from "./usage-offline";

/** The pen drive EXE's updater (desktop/preload.js), as the page sees it. */
export type UpdateProgress = { step: "check" | "download" | "backup" | "unpack" | "done" | "error"; text: string; got?: number; total?: number; version?: string; /** seconds left for this step */ left?: number | null; /** step n of "of" */ n?: number; of?: number };
export type DesktopUpdate = {
  info: () => Promise<{ ok: boolean; error?: string; current?: string; installed?: string | null; newer?: boolean; latest?: { version: string; notes: string; size: number; publishedAt: string } | null }>;
  online: () => Promise<{ ok: boolean; error?: string; version?: string }>;
  fromFile: () => Promise<{ ok: boolean; error?: string; canceled?: boolean; version?: string }>;
  restart: () => Promise<void>;
  onProgress: (fn: (p: UpdateProgress) => void) => () => void;
};

/** A daily copy of the pen drive records (desktop/core.js): on the drive or on this computer. */
export type DriveBackup = { where: "drive" | "computer"; day: string; name: string; bytes: number; at: string };

declare global {
  interface Window { k360Desktop?: { serial: string; machine?: string; version?: string; drive?: string; trialStart?: (ms: number) => Promise<number>; flush?: () => Promise<unknown>; records?: { read: () => string | null; save: (json: string) => Promise<boolean> }; backups?: { list: () => Promise<DriveBackup[]>; read: (where: string, name: string) => Promise<string | null> }; update?: DesktopUpdate } }
}

export const LICENSE_API = K360_API;
const K = { token: "k360-pd-token", first: "k360-pd-first", seen: "k360-pd-seen", reg: "k360-pd-reg", id: "k360-pd-id" };
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} };

export type Registration = { company: string; email: string; phone: string; ref?: string };

export function driveSerial(): string {
  const d = typeof window !== "undefined" ? window.k360Desktop : undefined;
  if (d?.serial) return d.serial;
  let id = get(K.id);
  if (!id) { id = `WEB-${crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`; put(K.id, id); }
  return id;
}
export const isDesktop = () => typeof window !== "undefined" && !!window.k360Desktop?.serial;
export const registration = (): Registration | null => { try { return JSON.parse(get(K.reg) || "null"); } catch { return null; } };

async function call(action: "register" | "activate" | "refresh", body: Record<string, unknown>) {
  const d = window.k360Desktop;
  // This drive's admin password goes to the /admin master sheet once; it is forgotten here when the server has it.
  const adminPass = offlineAuth.pendingAdmin();
  // The usage counted on this drive, offline days included, rides along with every check (lib/usage-offline.ts).
  const usage = action === "activate" ? null : usageLog.payload();
  const r = await fetch(`${LICENSE_API}/api/install/${action}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ serial: driveSerial(), kind: "pendrive", version: d?.version ?? "web", machine: d?.machine ?? "", ...(adminPass ? { adminPass } : {}), ...(usage ? { usage } : {}), ...body }),
  });
  const j = await r.json().catch(() => ({}));
  if (adminPass && j.adminSaved) offlineAuth.adminDelivered();
  return { ok: r.ok, token: j.token as string | undefined, error: j.error as string | undefined };
}

/** Keeps the latest time this drive has seen. Returns false when the clock has been set back. */
function clockOk() {
  const now = Date.now();
  const seen = Number(get(K.seen) || 0);
  if (seen && now < seen - 864e5) return false;
  put(K.seen, String(Math.max(now, seen)));
  return true;
}

function fromToken(): LicenseInfo | null {
  const t = get(K.token);
  return t ? verifyToken(t, driveSerial()) : null;
}

/**
 * When this drive's 14 days started: once per serial. The desktop shell also keeps it outside the data folder
 * (hidden on the drive and on the computer), so a wiped or restored data folder keeps the first start.
 */
async function trialFirst() {
  let first = Number(get(K.first) || 0);
  const keep = typeof window !== "undefined" ? window.k360Desktop?.trialStart : undefined;
  if (keep) { try { const kept = Number(await keep(first || Date.now())) || 0; if (kept && (!first || kept < first)) first = kept; } catch {} }
  if (!first) first = Date.now();
  put(K.first, String(first));
  return first;
}

/** A trial kept on the laptop until the drive first goes online. */
function localTrial(first: number): LicenseInfo {
  const reg = registration();
  return { id: "local", kind: "pendrive", serial: driveSerial(), company: reg?.company ?? "", trialEnds: new Date(first + TRIAL_DAYS * 864e5).toISOString(), until: null, status: "active" };
}

export const offlineLicense = {
  /** The licence to use now. Refreshes from the server in the background when online. */
  /** `now` is the latest time this drive has seen, so a clock set back a few hours does not add days either. */
  async load(): Promise<{ info: LicenseInfo; rules?: Rules; now: number }> {
    const ok = clockOk();
    let info = fromToken() ?? localTrial(await trialFirst());
    if (navigator.onLine) {
      try {
        const reg = registration();
        const r = await call(get(K.token) ? "refresh" : "register", { ...(reg ?? {}) });
        if (r.token && verifyToken(r.token, driveSerial())) { put(K.token, r.token); info = fromToken()!; put(K.seen, String(Date.now())); }
      } catch {}
    }
    // Clock set back and no fresh word from the server: treat the period as over until it can check.
    if (!ok && info.id === "local") info = { ...info, trialEnds: new Date(0).toISOString() };
    if (!ok && info.id !== "local" && !navigator.onLine) info = { ...info, until: null, trialEnds: new Date(0).toISOString() };
    return { info, now: Math.max(Date.now(), Number(get(K.seen) || 0)) };
  },
  async register(reg: Registration) {
    put(K.reg, JSON.stringify(reg));
    try {
      const r = await call("register", { ...reg });
      if (r.token) put(K.token, r.token);
      return { error: r.ok ? null : r.error ?? "Could not register" };
    } catch { return { error: null }; } // offline: the local trial runs until the drive is online
  },
  async activate(code: string): Promise<{ info?: LicenseInfo; error?: string }> {
    if (!navigator.onLine) return { error: "Connect to the internet once to activate (a phone hotspot works), or paste the licence file Sankhya OS sent you." };
    try {
      const r = await call("activate", { code });
      if (!r.token) return { error: r.error ?? "Could not activate." };
      put(K.token, r.token);
      return { info: fromToken() ?? undefined };
    } catch { return { error: "Could not reach Sankhya OS. Check the internet and try again." }; }
  },
  /** Licence file from /admin for a drive that cannot go online. */
  useFile(token: string): { info?: LicenseInfo; error?: string } {
    const info = verifyToken(token, driveSerial());
    if (!info) return { error: "This licence file is not for this pen drive." };
    put(K.token, token.trim());
    put(K.seen, String(Date.now()));
    return { info };
  },
};
