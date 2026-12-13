// Restore points for every company (db/2026-12-13-backups.sql).
// - A daily copy of the whole company is taken before the first change of each day (India time).
// - The owner can save one by hand, and restore any of them from Settings; /admin can do the same for support.
// - A restore first saves the data as it is now ("before-restore"), so a restore can itself be undone.
// Until the SQL has been run, everything here fails quietly and saving carries on as before.
import { rpc } from "./db";
import { ALL_SECTIONS, type Section } from "@/lib/stone/perm";

export type BackupKind = "daily" | "manual" | "before-restore";
export type BackupPoint = { id: string; kind: BackupKind; day: string; bytes: number; by: string | null; at: string };
type Stored = Record<string, { data: unknown; version: number; at?: string }>;
export type Snapshot = { v: 1; at: string; sections: Record<string, unknown> };

const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
// Orgs whose daily copy is known to exist today, so each warm server checks the database once a day per company.
const done = new Map<string, string>();

/** The whole company as it is now. */
export async function snapshot(org: string): Promise<Snapshot> {
  const got = await rpc<Stored>("k_data_get", { p_org: org, p_sections: ALL_SECTIONS });
  const sections: Record<string, unknown> = {};
  for (const s of ALL_SECTIONS) if (got?.[s]) sections[s] = got[s].data;
  return { v: 1, at: new Date().toISOString(), sections };
}

export async function savePoint(org: string, kind: BackupKind, by: string | null, snap?: Snapshot) {
  const data = snap ?? (await snapshot(org));
  return rpc<string | null>("k_backup_save", { p_org: org, p_kind: kind, p_data: data, p_by: by });
}

/** Before the first change of the day: keep a copy of the company as it was. Never blocks a save. */
export async function dailyPointBeforeSave(org: string) {
  const day = todayIST();
  if (done.get(org) === day) return;
  try {
    if (!(await rpc<boolean>("k_backup_has_today", { p_org: org }))) await savePoint(org, "daily", "auto");
    done.set(org, day);
  } catch (e) {
    console.error("daily restore point", org, e instanceof Error ? e.message : e);
  }
}

export const listPoints = (org: string) => rpc<BackupPoint[]>("k_backup_list", { p_org: org });

/**
 * Puts a restore point's data back. Saves the current data first ("before-restore").
 * Sections that did not exist in the restore point are emptied, so the company is exactly as it was then.
 */
export async function restorePoint(org: string, id: string, by: string, user: string | null) {
  const snap = await rpc<Snapshot | null>("k_backup_get", { p_org: org, p_id: id });
  if (!snap || snap.v !== 1 || !snap.sections) throw new Error("That restore point was not found.");
  return applySnapshot(org, snap, by, user);
}

export async function applySnapshot(org: string, snap: Snapshot, by: string, user: string | null) {
  const now = await snapshot(org);
  await savePoint(org, "before-restore", by, now);
  const cur = await rpc<Stored>("k_data_get", { p_org: org, p_sections: ALL_SECTIONS });
  const items = ALL_SECTIONS.filter((s) => s in snap.sections || cur?.[s]).map((s: Section) => ({
    section: s,
    data: s in snap.sections ? snap.sections[s] : emptyOf(cur?.[s]?.data),
    base: cur?.[s]?.version ?? null,
  }));
  const r = await rpc<{ ok: boolean; conflict?: string[] }>("k_data_put_many", { p_org: org, p_user: user, p_items: items });
  if (!r?.ok) throw new Error("Someone saved a change at the same moment. Try the restore again.");
  return { sections: items.length };
}

const emptyOf = (v: unknown) => (Array.isArray(v) ? [] : v && typeof v === "object" ? {} : null);
