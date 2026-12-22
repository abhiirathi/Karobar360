"use client";
import { addDemoPhotos } from "./demophotos";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Sentry from "@sentry/nextjs";
import { applyPurge } from "./calc";
import { DEFAULT_SETTINGS, seed, seedLabour } from "./seed";
import { driveSave, driveView, seesAll } from "./access";
import { ALL_SECTIONS, permsOf, type Me, type Perms, type Section } from "./perm";
import type { StoneDB } from "./types";
import { migrateBlocks } from "./godowns";
import type { LicenseInfo } from "@/lib/license";

const KEY = "karobar360.stone.v6"; // v6: godowns, processing and lots in the sample company
/** demo: the sample company in this browser. cloud: a company account. offline: the pen drive edition, data on the drive. */
export type StoneMode = "demo" | "cloud" | "offline";
export type Status = "loading" | "ready" | "signedout" | "error" | "setup" | "locked";
/** The licence the server sent with the data: its view and its clock (`now`), and when it arrived here (`at`). */
export type LicSeed = { info: LicenseInfo; now: number; at: number };
// The pen drive edition keeps its data in the browser storage of the desktop shell, which lives on the drive.
const OFF_KEY = "karobar360.offline.v1";
const local = (m: StoneMode) => m === "demo" || m === "offline";

function loadLocal(): StoneDB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const db = JSON.parse(raw) as StoneDB;
      if (db && db.v === 1) {
        const moved = migrateBlocks(db);
        if (applyPurge(db) || moved) saveLocal(db);
        // Sample company saved before the labour page existed: add its workers.
        if (!db.labour) { db.labour = seedLabour(db.settings); saveLocal(db); }
        // Saved before the sample photos existed: add them, so Find by photo can be tried.
        if (![...(db.blocks ?? []), ...(db.lots ?? [])].some((x) => x.photos?.length) && addDemoPhotos(db)) saveLocal(db);
        return db;
      }
    }
  } catch {}
  return seed();
}

function saveLocal(db: StoneDB, key = KEY) {
  try {
    localStorage.setItem(key, JSON.stringify(db));
    // Pen drive edition: have the desktop shell write the storage to the drive now, not whenever Chromium gets to it.
    window.k360Desktop?.flush?.().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

/** Pen drive EXE: the records file on the drive (desktop/main.js). Absent in a plain browser. */
const driveFile = () => (typeof window !== "undefined" ? window.k360Desktop?.records : undefined);

/**
 * Pen drive edition: saves the records. In the EXE they go to a file on the drive (no 10 MB storage limit);
 * the write finishes in the background and onFail is called if the drive refused it (pulled out, full).
 * In a plain browser (trying the offline edition on the web) they stay in the browser storage.
 */
function saveOffline(db: StoneDB, onFail?: () => void) {
  const f = driveFile();
  if (!f) return saveLocal(db, OFF_KEY);
  f.save(JSON.stringify(db)).then((ok) => { if (!ok) onFail?.(); }, () => onFail?.());
  return true;
}

function loadOffline(): StoneDB | null {
  try {
    const f = driveFile();
    let raw = f ? f.read() : null;
    const old = localStorage.getItem(OFF_KEY);
    if (f && raw && old) {
      // Moved to the file on an earlier start, and the file reads back: free the old copy in the window storage.
      localStorage.removeItem(OFF_KEY);
      window.k360Desktop?.flush?.().catch(() => {});
    }
    // A drive set up before the records file existed: open from the window storage and copy it into the file.
    // The old copy stays until a later start finds the file, so nothing is lost if this first write fails.
    const moving = !!f && !raw && !!old;
    if (!raw) raw = old;
    if (!raw) return null;
    const db = JSON.parse(raw) as StoneDB;
    if (db?.v !== 1) return null;
    if (migrateBlocks(db) || applyPurge(db) || moving) saveOffline(db);
    return db;
  } catch { return null; }
}

const EMPTY = { parties: [], blocks: [], mineCosts: [], jobs: [], lots: [], damages: [], shipments: [], sales: [], jobwork: [], stores: { items: [], moves: [] }, tally: undefined };

type Payload = { me: Me; sections: Record<string, { data: unknown; version: number }>; read: Section[]; write: Section[]; lic?: { info: LicenseInfo; now: number } | null };

/** Copies of the sample company from older versions of the app, never read again: they only fill the storage quota. */
const OLD_KEYS = ["karobar360.stone.v1", "karobar360.stone.v2", "karobar360.stone.v3", "karobar360.stone.v4", "karobar360.stone.v5", "stone.v1", "stone.v3", "stone.v4"];
function dropOldCopies() {
  try { for (const k of OLD_KEYS) localStorage.removeItem(k); } catch {}
}

function build(p: Payload): StoneDB {
  const s = p.sections;
  const arr = (k: Section) => (Array.isArray(s[k]?.data) ? (s[k].data as never[]) : []);
  return {
    v: 1,
    settings: { ...DEFAULT_SETTINGS, ownMines: [], ...((s.settings?.data as object) ?? { company: p.me.orgName }) },
    parties: arr("parties"), blocks: arr("blocks"), mineCosts: arr("mineCosts"), jobs: arr("jobs"), lots: arr("lots"),
    damages: arr("damages"), shipments: arr("shipments"), sales: arr("sales"), jobwork: arr("jobwork"),
    tally: (s.tally?.data as StoneDB["tally"]) ?? undefined,
    tallyCfg: (s.tallyCfg?.data as StoneDB["tallyCfg"]) ?? undefined,
    stores: (s.stores?.data as StoneDB["stores"]) ?? undefined,
    labour: arr("labour"),
    payments: arr("payments"),
    counts: arr("counts"),
    sawRuns: arr("sawRuns"),
    quotes: arr("quotes"),
  };
}

const sec = (db: StoneDB, k: Section) => (db as unknown as Record<string, unknown>)[k];

const NO_EDIT = "You can view this but not change it. Ask your owner for edit access.";

/** `member`: pen drive edition, the person of the team who is signed in (null: the owner). */
export function useStone(mode: StoneMode, member: Me | null = null) {
  const who = useRef(member);
  who.current = member;
  const [db, setDb] = useState<StoneDB | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: "neg" | "good" | "plain" } | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lic, setLic] = useState<LicSeed | null>(null);
  const dbRef = useRef<StoneDB | null>(null);
  const versions = useRef<Record<string, number>>({});
  const access = useRef<{ read: Set<Section>; write: Set<Section>; all: boolean }>({ read: new Set(ALL_SECTIONS), write: new Set(ALL_SECTIONS), all: true });
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);

  const set = (next: StoneDB) => { dbRef.current = next; setDb(next); };
  const say = useCallback((text: string, tone: "neg" | "good" | "plain" = "plain") => {
    setNotice({ text, tone });
    window.setTimeout(() => setNotice((n) => (n?.text === text ? null : n)), 5000);
  }, []);

  /** The server says the trial or the paid year has ended: show the lock screen. Data stays on the server. */
  const lockOut = useCallback((j: { me?: Me; lic?: { info: LicenseInfo; now: number } | null }) => {
    if (j.me) setMe(j.me);
    if (j.lic?.info) setLic({ ...j.lic, at: Date.now() });
    setStatus("locked");
  }, []);

  const fetchCloud = useCallback(async (): Promise<StoneDB | null> => {
    const r = await fetch("/api/stone/data", { cache: "no-store" });
    if (r.status === 401) { setStatus("signedout"); setMe(null); return null; }
    if (r.status === 402) { lockOut(await r.json().catch(() => ({}))); return null; }
    if (!r.ok) throw new Error(String(r.status));
    const p = (await r.json()) as Payload;
    if (p.lic?.info) setLic({ ...p.lic, at: Date.now() });
    versions.current = Object.fromEntries(Object.entries(p.sections).map(([k, v]) => [k, v.version]));
    access.current = { read: new Set(p.read), write: new Set(p.write), all: seesAll(permsOf(p.me)) };
    setMe(p.me);
    const d = build(p);
    migrateBlocks(d);
    return d;
  }, [lockOut]);

  useEffect(() => { dropOldCopies(); }, []);

  useEffect(() => {
    if (mode === "demo") {
      set(loadLocal());
      setStatus("ready");
      // The sample company open in two tabs (the marketplace has its own): take what the other one saved, or the next save here would undo it.
      const other = (e: StorageEvent) => { if (e.key === KEY && e.newValue && e.newValue !== JSON.stringify(dbRef.current)) set(loadLocal()); };
      window.addEventListener("storage", other);
      return () => window.removeEventListener("storage", other);
    }
    if (mode === "offline") {
      const d = loadOffline();
      if (d) { set(d); setStatus("ready"); } else setStatus("setup");
      return;
    }
    let alive = true;
    fetchCloud().then((d) => { if (alive && d) { set(d); setStatus("ready"); } }).catch(() => alive && setStatus("error"));
    let last = Date.now();
    const refresh = async () => {
      if (document.hidden || pending.current > 0) return;
      last = Date.now();
      try {
        const d = await fetchCloud();
        if (d && pending.current === 0 && JSON.stringify(d) !== JSON.stringify(dbRef.current)) set(d);
      } catch {}
    };
    const t = window.setInterval(refresh, 30000);
    // Back from another tab (the marketplace has its own): show what changed there now, not at the next round.
    const back = () => { if (!document.hidden && dbRef.current && Date.now() - last > 3000) void refresh(); };
    document.addEventListener("visibilitychange", back);
    return () => { alive = false; window.clearInterval(t); document.removeEventListener("visibilitychange", back); };
  }, [mode, fetchCloud]);

  const push = useCallback(async (fn: (d: StoneDB) => void, attempt = 0): Promise<void> => {
    const base = dbRef.current;
    if (!base) return;
    const next = structuredClone(base);
    fn(next);
    const W = access.current.write;
    // Old records are cleared only by someone who sees them whole.
    if (access.current.all && W.has("sales") && W.has("lots") && W.has("blocks")) applyPurge(next);
    const changed = ALL_SECTIONS.filter((k) => k !== "tally" && JSON.stringify(sec(base, k)) !== JSON.stringify(sec(next, k)));
    if (!changed.length) return;
    const blocked = changed.filter((k) => !W.has(k));
    if (blocked.length) { say(NO_EDIT, "neg"); return; }
    set(next);
    const items = changed.map((k) => ({ section: k, data: sec(next, k), base: versions.current[k] ?? null }));
    setSaving(true);
    try {
      const r = await fetch("/api/stone/data", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        Object.assign(versions.current, j.versions ?? {});
        // Swap uploaded photos for their stored file links, unless the section changed again meanwhile.
        if (j.echo && dbRef.current) {
          const cur = structuredClone(dbRef.current) as unknown as Record<string, unknown>;
          let touched = false;
          for (const [k, v] of Object.entries(j.echo as Record<string, unknown>)) {
            if (JSON.stringify(cur[k]) === JSON.stringify(sec(next, k as Section))) { cur[k] = v; touched = true; }
          }
          if (touched) set(cur as unknown as StoneDB);
        }
        setSaveError(false);
        // The company's marketplace page, open in another tab, looks at its stock again now instead of at its next round.
        try { const ch = new BroadcastChannel("sankhya-stock"); ch.postMessage(1); ch.close(); } catch {}
        return;
      }
      if (r.status === 409 && attempt < 2) {
        // Someone else saved first: take their version and apply this change again on top of it.
        const fresh = await fetchCloud();
        if (fresh) { set(fresh); return push(fn, attempt + 1); }
      }
      if (r.status === 401) { setStatus("signedout"); return; }
      if (r.status === 402) { lockOut(j); return; }
      Sentry.captureMessage(`Save refused: HTTP ${r.status}`, { level: "error", tags: { area: "save" }, extra: { status: r.status, sections: changed, error: j.error } });
      const fresh = await fetchCloud().catch(() => null);
      if (fresh) set(fresh);
      say(j.error ?? "Could not save. Check the connection and try again.", "neg");
      setSaveError(true);
    } catch {
      say("No connection. Your last change was not saved.", "neg");
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }, [fetchCloud, say, lockOut]);

  const update = useCallback((fn: (d: StoneDB) => void) => {
    if (local(mode)) {
      const prev = dbRef.current;
      if (!prev) return;
      let next: StoneDB;
      if (mode === "offline" && who.current) {
        // Someone of the team: they change what they see, and it goes over the full records within their access.
        const p = permsOf(who.current), seen = driveView(prev, p), after = structuredClone(seen);
        fn(after);
        const merged = driveSave(prev, seen, after, p);
        if (!merged) { say(NO_EDIT, "neg"); return; }
        next = merged;
      } else {
        next = structuredClone(prev);
        fn(next);
        applyPurge(next);
      }
      setSaveError(!(mode === "offline" ? saveOffline(next, () => setSaveError(true)) : saveLocal(next, KEY)));
      set(next);
      return;
    }
    pending.current++;
    queue.current = queue.current.then(() => push(fn)).finally(() => { pending.current--; });
  }, [mode, push, say]);

  const reset = useCallback((empty = false) => {
    const fresh = seed();
    const cur = dbRef.current;
    if (mode === "offline" && who.current) return; // only the owner starts over
    if (mode === "demo") {
      const next: StoneDB = empty ? { ...fresh, ...EMPTY, settings: { ...fresh.settings, firms: [] } } : fresh;
      saveLocal(next);
      set(next);
      return;
    }
    if (mode === "offline" && cur) {
      const src = empty ? { ...fresh, ...EMPTY } : fresh;
      const next: StoneDB = { ...src, settings: empty ? cur.settings : { ...fresh.settings, company: cur.settings.company, phone: cur.settings.phone, modules: cur.settings.modules, dashboard: cur.settings.dashboard } };
      saveOffline(next);
      set(next);
      return;
    }
    // In a company account, keep its own name and settings; replace only the records.
    update((d) => {
      const src = empty ? { ...fresh, ...EMPTY } : fresh;
      d.parties = src.parties; d.blocks = src.blocks; d.mineCosts = src.mineCosts; d.jobs = src.jobs; d.lots = src.lots;
      d.damages = src.damages; d.shipments = src.shipments; d.sales = src.sales; d.stores = src.stores;
      if (!empty && cur) d.settings = { ...fresh.settings, company: cur.settings.company, phone: cur.settings.phone, modules: cur.settings.modules, catalogue: cur.settings.catalogue, dashboard: cur.settings.dashboard };
    });
  }, [mode, update]);

  const replace = useCallback((next: StoneDB) => {
    if (local(mode)) { if (mode === "offline") saveOffline(next); else saveLocal(next, KEY); set(next); return; }
    update((d) => { Object.assign(d, structuredClone(next)); });
  }, [mode, update]);

  const signOut = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setStatus("signedout");
    setMe(null);
    set(null as unknown as StoneDB);
  }, []);

  const reload = useCallback(async () => {
    setStatus("loading");
    try { const d = await fetchCloud(); if (d) { set(d); setStatus("ready"); } } catch { setStatus("error"); }
  }, [fetchCloud]);

  /** Owner, while locked: the company's data as a backup file. The server allows only this read. */
  const backupCloud = useCallback(async (): Promise<StoneDB | null> => {
    const r = await fetch("/api/stone/data?backup=1", { cache: "no-store" });
    if (!r.ok) return null;
    return build((await r.json()) as Payload);
  }, []);

  /** Pen drive edition, first run: an empty workspace with the company's own name and sections. */
  const createOffline = useCallback((settings: StoneDB["settings"]) => {
    const fresh = seed();
    const next: StoneDB = { ...fresh, ...EMPTY, labour: [], payments: [], counts: [], sawRuns: [], quotes: [], settings: { ...fresh.settings, ...settings, firms: settings.firms ?? [] } };
    saveOffline(next);
    set(next);
    setStatus("ready");
  }, []);

  // Pen drive: `full` is everything on the drive (for the sync with the web account); `db` is what this person may see.
  const view = useMemo(() => (mode === "offline" && member && db ? driveView(db, permsOf(member)) : db), [mode, member, db]);
  const perms: Perms = mode === "offline" && member ? permsOf(member) : local(mode) ? permsOf({ isOwner: true, perms: { areas: {}, costs: true, team: true } }) : permsOf(me);
  return { db: view, full: db, update, reset, replace, saveError, saving, status, me: mode === "offline" ? member : me, perms, notice, say, signOut, reload, createOffline, lic, backupCloud };
}
