// Pen drive ↔ web account sync: the drive's side (app/api/drive-sync is the web's).
//
// The owner links a drive once, with the email of the web account and the 6-digit code it is sent. After that,
// whenever the drive is online (on opening, every few minutes, and shortly after a change) each section of the
// records (blocks, lots, sales, …) is compared with the web's copy:
//   - changed only here      → sent to the web
//   - changed only on the web → taken from the web
//   - changed on both         → the later change wins; the other copy is kept as a restore point on the web account
// The drive keeps photos inside the records; the web keeps them as files. Photos are sent one by one first, so no
// request carries more than one photo, and fetched one by one when the web sends records with new photos.
import { K360_API } from "@/lib/contact";
import { comboOn, type LicenseInfo } from "@/lib/license";
import { ALL_SECTIONS, type Me, type Section } from "./perm";
import { DATA_URL, FILE_REF, mapFiles } from "./syncfiles";
import type { StoneDB } from "./types";

const KEY = "sankhya.drivesync.v1";
const API = `${K360_API}/api/drive-sync`;

export type SyncState = {
  token: string;
  email: string;
  orgName: string;
  /** Web version of each section at the last sync, and a fingerprint of the drive's copy then. */
  base: Partial<Record<Section, number>>;
  hash: Partial<Record<Section, string>>;
  /** When the drive's copy of a section was first seen changed since the last sync (ms). */
  changedAt: Partial<Record<Section, number>>;
  /** Photos already on the web: fingerprint of the data URL → "file:<id>". */
  files: Record<string, string>;
  /** The first sync has been done (the owner chose which copy to keep, or one side was empty). */
  ready: boolean;
  lastSync: number;
  error: string;
  relink: boolean;
  /** false once the web says the account is not on the Combo version: sync stops until it is. */
  combo?: boolean;
  /** The web account's licence at the last sync: a linked drive uses it (no package limits). */
  lic: { info: LicenseInfo; now: number; at: number } | null;
};

// ---- state kept on the drive ------------------------------------------------------------------------------------

let state: SyncState | null = null;
let busy = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function load(): SyncState | null {
  if (state) return state;
  try { const raw = localStorage.getItem(KEY); state = raw ? (JSON.parse(raw) as SyncState) : null; } catch { state = null; }
  return state;
}
function save(next: SyncState | null) {
  state = next;
  try { if (next) localStorage.setItem(KEY, JSON.stringify(next)); else localStorage.removeItem(KEY); } catch {}
  emit();
}
const patch = (p: Partial<SyncState>) => { const s = load(); if (s) save({ ...s, ...p }); };
export const isBusy = () => busy;
/** The account is on the Combo version, as the web last said (and its end day has not passed). */
export const comboActive = (st: SyncState | null) => !!st && st.combo !== false && comboOn(st.lic?.info.combo);

// ---- helpers ----------------------------------------------------------------------------------------------------

/** FNV-1a over the text, with its length: enough to tell whether a section changed. */
function fp(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${(h >>> 0).toString(36)}.${text.length.toString(36)}`;
}
const secOf = (db: StoneDB, k: Section) => (db as unknown as Record<string, unknown>)[k] ?? null;
const hashOf = (v: unknown) => fp(JSON.stringify(v ?? null));
const clone = <T,>(v: T): T => (v == null ? v : (JSON.parse(JSON.stringify(v)) as T));
/** Records that count as "this side has data" when a drive is first linked. */
const hasRecords = (get: (k: Section) => unknown) => (["blocks", "lots", "sales", "parties", "jobwork", "payments"] as Section[]).some((k) => { const v = get(k); return Array.isArray(v) && v.length > 0; });

async function call<T>(path: string, init: RequestInit = {}, token = load()?.token): Promise<{ ok: boolean; status: number; j: T & { error?: string; relink?: boolean } }> {
  const r = await fetch(`${API}/${path}`, { ...init, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) }, cache: "no-store" });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string; relink?: boolean };
  return { ok: r.ok, status: r.status, j };
}

type Sections = Record<Section, { data: unknown; version: number; at: string | null }>;
type Got = { me: Me; sections: Sections; lic: { info: LicenseInfo; now: number } };

async function fetchWeb(): Promise<Got | null> {
  const r = await call<Got>("data");
  if (r.ok) { patch({ lic: { ...r.j.lic, at: Date.now() }, error: "", relink: false, combo: true }); return r.j; }
  const lic = (r.j as { lic?: Got["lic"] }).lic;
  const noCombo = (r.j as { combo?: boolean }).combo === false;
  patch({ error: r.j.error || "Could not reach the web account.", relink: !!r.j.relink, ...(noCombo ? { combo: false } : {}), ...(lic ? { lic: { ...lic, at: Date.now() } } : {}) });
  return null;
}

/** Drive → web: every photo not yet on the web is sent on its own; the records then carry only "file:<id>". */
async function toRefs(k: Section, data: unknown) {
  const s = load()!;
  const files = { ...s.files };
  const out = await mapFiles(k, clone(data), async (v) => {
    if (!DATA_URL.test(v)) return v;
    const h = fp(v);
    if (files[h]) return files[h];
    const r = await call<{ ref: string }>("file", { method: "POST", body: JSON.stringify({ data: v }) });
    if (!r.ok || !r.j.ref) throw new Error(r.j.error || "A photo could not be sent.");
    files[h] = r.j.ref;
    return r.j.ref;
  });
  patch({ files });
  return out;
}

/** Web → drive: "file:<id>" becomes the photo itself, from the drive's own copy when it already has it. */
async function toData(k: Section, data: unknown, db: StoneDB) {
  const s = load()!;
  const known = new Map<string, string>(); // file:<id> → data URL already on the drive
  const byHash = new Map(Object.entries(s.files).map(([h, ref]) => [ref, h]));
  if (byHash.size) for (const sec of ALL_SECTIONS) await mapFiles(sec, clone(secOf(db, sec)), async (v) => { if (DATA_URL.test(v)) { const ref = s.files[fp(v)]; if (ref) known.set(ref, v); } return v; });
  return mapFiles(k, clone(data), async (v) => {
    if (!FILE_REF.test(v)) return v;
    if (known.has(v)) return known.get(v)!;
    const r = await call<{ data: string }>(`file?id=${v.slice(5)}`);
    if (!r.ok || !r.j.data) return v; // shown as a missing photo until the next sync fetches it
    known.set(v, r.j.data);
    const files = load()!.files;
    files[fp(r.j.data)] = v;
    return r.j.data;
  });
}

// ---- linking ----------------------------------------------------------------------------------------------------

export async function askCode(email: string) {
  const r = await call<{ ok: boolean }>("code", { method: "POST", body: JSON.stringify({ email }) }, "");
  return r.ok ? null : r.j.error || "Could not send the code. Check the internet and try again.";
}

export type LinkResult = { error: string } | { choose: true; orgName: string } | { done: true };

/** Checks the code, keeps the web session on the drive, and does the first sync if only one side has records. */
export async function link(email: string, code: string, db: StoneDB, apply: (db: StoneDB) => void): Promise<LinkResult> {
  const r = await call<{ token: string; me: Me }>("link", { method: "POST", body: JSON.stringify({ email, code }) }, "");
  if (!r.ok || !r.j.token) return { error: r.j.error || "Could not link. Check the internet and try again." };
  save({ token: r.j.token, email, orgName: r.j.me.orgName ?? "", base: {}, hash: {}, changedAt: {}, files: {}, ready: false, lastSync: 0, error: "", relink: false, lic: null });
  const web = await fetchWeb();
  if (!web) return { error: load()?.error || "Could not read the web account." };
  const webHas = hasRecords((k) => web.sections[k]?.data);
  const driveHas = hasRecords((k) => secOf(db, k));
  if (webHas && driveHas) return { choose: true, orgName: r.j.me.orgName ?? "" };
  const e = await firstSync(webHas ? "web" : "drive", db, apply, web);
  return e ? { error: e } : { done: true };
}

/** The first sync: one copy becomes both. The other is kept as a restore point on the web account first. */
export async function firstSync(keep: "web" | "drive", db: StoneDB, apply: (db: StoneDB) => void, got?: Got | null): Promise<string | null> {
  if (busy) return "A sync is running. Try again in a minute.";
  busy = true; emit();
  try {
    const web = got ?? (await fetchWeb());
    if (!web) return load()?.error || "Could not read the web account.";
    const base: SyncState["base"] = {};
    const hash: SyncState["hash"] = {};
    if (keep === "drive") {
      const items = [];
      for (const k of ALL_SECTIONS) if (secOf(db, k) != null) items.push({ section: k, data: await toRefs(k, secOf(db, k)), base: web.sections[k]?.version ?? 0 });
      const r = await call<{ versions: Record<string, number> }>("data", { method: "PUT", body: JSON.stringify({ items, point: hasRecords((k) => web.sections[k]?.data) }) });
      if (!r.ok) return r.j.error || "The web account did not take the records. Try again.";
      for (const k of ALL_SECTIONS) { base[k] = r.j.versions?.[k] ?? web.sections[k]?.version ?? 0; hash[k] = hashOf(secOf(db, k)); }
    } else {
      if (hasRecords((k) => secOf(db, k))) {
        const sections: Record<string, unknown> = {};
        for (const k of ALL_SECTIONS) sections[k] = await toRefs(k, secOf(db, k));
        const p = await call("point", { method: "POST", body: JSON.stringify({ sections }) });
        if (!p.ok) return p.j.error || "Could not keep the pen drive's copy on the web first, so nothing was changed.";
      }
      const next = clone(db) as unknown as Record<string, unknown>;
      for (const k of ALL_SECTIONS) {
        const w = web.sections[k];
        if (w?.data != null) next[k] = await toData(k, w.data, db);
        base[k] = w?.version ?? 0;
        hash[k] = hashOf(next[k]);
      }
      apply(next as unknown as StoneDB);
    }
    patch({ base, hash, changedAt: {}, ready: true, lastSync: Date.now(), error: "" });
    return null;
  } catch (e) {
    const m = e instanceof Error ? e.message : "Sync stopped.";
    patch({ error: m });
    return m;
  } finally { busy = false; emit(); }
}

export async function unlink() {
  if (load()?.token) await call("unlink", { method: "POST", body: "{}" }).catch(() => null);
  save(null);
}

// ---- the regular sync -------------------------------------------------------------------------------------------

/** Notes which sections changed on the drive since the last sync, and when they were first seen changed. */
export function noteChanges(db: StoneDB) {
  const s = load();
  if (!s?.ready) return;
  const changedAt = { ...s.changedAt };
  let any = false;
  for (const k of ALL_SECTIONS) if (!changedAt[k] && hashOf(secOf(db, k)) !== s.hash[k]) { changedAt[k] = Date.now(); any = true; }
  if (any) patch({ changedAt });
}

/**
 * One round: compares every section and sends or takes what changed. `getDb` gives the drive's records as they
 * are now (the owner may keep typing meanwhile); `apply` saves the records taken from the web.
 */
export async function syncNow(getDb: () => StoneDB | null, apply: (db: StoneDB) => void): Promise<string | null> {
  const s0 = load();
  if (!s0?.token || !s0.ready || busy) return null;
  if (typeof navigator !== "undefined" && navigator.onLine === false) { patch({ error: "Offline. Changes are sent when the internet is back." }); return null; }
  busy = true; emit();
  try {
    const db = getDb();
    if (!db) return null;
    noteChanges(db);
    const web = await fetchWeb();
    if (!web) return load()!.error;
    const s = load()!;
    const push: Section[] = [];
    const pull: Section[] = [];
    let conflictLocalWins = false;
    const losers: Section[] = []; // drive copies replaced by a later web change
    const now = { ...Object.fromEntries(ALL_SECTIONS.map((k) => [k, hashOf(secOf(db, k))])) } as Record<Section, string>;
    for (const k of ALL_SECTIONS) {
      const w = web.sections[k];
      const mine = now[k] !== s.hash[k];
      const theirs = (w?.version ?? 0) !== (s.base[k] ?? 0);
      if (mine && !theirs) push.push(k);
      else if (theirs && !mine) pull.push(k);
      else if (mine && theirs) {
        const webAt = w?.at ? Date.parse(w.at) : 0;
        const driveAt = s.changedAt[k] ?? Date.now();
        if (driveAt >= webAt) { push.push(k); conflictLocalWins = true; } else { pull.push(k); losers.push(k); }
      }
    }
    const base = { ...s.base };
    const hash = { ...s.hash };
    const changedAt = { ...s.changedAt };
    if (push.length) {
      const items = [];
      for (const k of push) items.push({ section: k, data: await toRefs(k, secOf(db, k)), base: web.sections[k]?.version ?? 0 });
      const r = await call<{ versions: Record<string, number>; conflict?: string[] }>("data", { method: "PUT", body: JSON.stringify({ items, point: conflictLocalWins }) });
      if (r.status === 409) { patch({ error: "The web changed while syncing. Trying again shortly." }); return null; }
      if (!r.ok) { patch({ error: r.j.error || "The web account did not take the changes. Trying again shortly." }); return load()!.error; }
      for (const k of push) { base[k] = r.j.versions?.[k] ?? base[k]; hash[k] = now[k]; delete changedAt[k]; }
    }
    if (pull.length) {
      if (losers.length) {
        const sections: Record<string, unknown> = {};
        for (const k of ALL_SECTIONS) sections[k] = await toRefs(k, secOf(db, k));
        const p = await call("point", { method: "POST", body: JSON.stringify({ sections }) });
        if (!p.ok) { patch({ error: p.j.error || "Could not keep the pen drive's copy first; nothing was taken from the web." }); return load()!.error; }
      }
      const got: Partial<Record<Section, unknown>> = {};
      for (const k of pull) got[k] = await toData(k, web.sections[k]?.data, db);
      // Take only sections nobody changed on the drive while the photos were fetched.
      const latest = getDb();
      if (latest) {
        const next = { ...latest } as unknown as Record<string, unknown>;
        let took = false;
        for (const k of pull) {
          if (hashOf(secOf(latest, k)) !== now[k]) continue; // typed into meanwhile: next round compares again
          if (got[k] != null) next[k] = got[k];
          base[k] = web.sections[k]?.version ?? 0;
          hash[k] = hashOf(next[k]);
          delete changedAt[k];
          took = true;
        }
        if (took) apply(next as unknown as StoneDB);
      }
    }
    patch({ base, hash, changedAt, lastSync: Date.now(), error: "" });
    return null;
  } catch (e) {
    const m = e instanceof Error ? e.message : "Sync stopped.";
    patch({ error: m });
    return m;
  } finally { busy = false; emit(); }
}
