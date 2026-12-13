"use client";
import { useEffect, useState } from "react";
import { HardDrive, Laptop, RotateCcw, Save } from "lucide-react";
import type { StoneDB } from "@/lib/stone/types";
import type { DriveBackup } from "@/lib/license-offline";
import { Note } from "./ui";

type Point = { id: string; kind: "daily" | "manual" | "before-restore"; day: string; bytes: number; by: string | null; at: string };
const KIND: Record<Point["kind"], string> = { daily: "Daily", manual: "Saved by hand", "before-restore": "Before a restore" };
const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const day = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

/**
 * Settings → Your data → Restore points.
 * Company accounts (owner only): the copies kept online each day, saved by hand, or before a restore.
 * Pen drive EXE: the daily copies on the drive and on this laptop.
 */
export default function RestorePoints({ mode, replace }: { mode: "cloud" | "offline"; replace: (db: StoneDB) => void }) {
  return mode === "cloud" ? <Online /> : <Drive replace={replace} />;
}

function Online() {
  const [points, setPoints] = useState<Point[] | null>(null);
  const [setup, setSetup] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [all, setAll] = useState(false);
  const load = () => fetch("/api/stone/backups", { cache: "no-store" }).then(async (r) => { const j = await r.json().catch(() => ({})); if (r.status === 501) setSetup(true); setPoints(j.points ?? []); }).catch(() => setPoints([]));
  useEffect(() => { load(); }, []);
  const act = async (body: { action: "save" | "restore"; id?: string }) => {
    setBusy(true); setMsg("");
    const r = await fetch("/api/stone/backups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false); setSure(null);
    if (!r?.ok) return setMsg(j?.error ?? "Could not do that. Try again.");
    if (body.action === "restore") { setMsg("Restored. Opening the restored data…"); setTimeout(() => window.location.reload(), 900); return; }
    setMsg("Restore point saved."); load();
  };
  if (setup) return null;
  const shown = (points ?? []).slice(0, all ? undefined : 6);
  return (
    <div className="mt-3 rounded-2xl bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div>
          <div className="font-medium">Restore points</div>
          <p className="mt-0.5 text-[0.84rem] text-ink-3">A copy of the whole company is kept every day before the first change, for 35 days. Restoring keeps today&apos;s data as a restore point too, so it can be undone.</p>
        </div>
        <button className="btn btn-quiet btn-sm ml-auto" disabled={busy} onClick={() => act({ action: "save" })}><Save size={14} />Save one now</button>
      </div>
      {msg && <div className="mt-3"><Note>{msg}</Note></div>}
      {!points ? <p className="mt-3 text-sm text-ink-3">Loading…</p> : !points.length ? <p className="mt-3 text-sm text-ink-3">The first restore point is taken before your next change.</p> : (
        <ul className="mt-3 divide-y divide-surface-2">
          {shown.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="num font-medium">{when(p.at)}</span>
              <span className="text-[0.82rem] text-ink-3">{KIND[p.kind]}{p.by && p.kind !== "daily" ? ` · ${p.by}` : ""}</span>
              {sure === p.id
                ? <span className="ml-auto flex gap-2"><button className="btn btn-quiet btn-sm" onClick={() => setSure(null)}>Cancel</button><button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act({ action: "restore", id: p.id })}>Yes, go back to this</button></span>
                : <button className="btn btn-quiet btn-sm ml-auto" onClick={() => setSure(p.id)}><RotateCcw size={14} />Restore</button>}
            </li>
          ))}
        </ul>
      )}
      {sure && <div className="mt-2"><Note tone="warn">Everyone in the company will see the data as it was at that time. Changes made after it are kept in a new restore point, not lost.</Note></div>}
      {(points?.length ?? 0) > 6 && <button className="btn btn-quiet btn-sm mt-2" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${points!.length}`}</button>}
    </div>
  );
}

function Drive({ replace }: { replace: (db: StoneDB) => void }) {
  const bridge = typeof window !== "undefined" ? window.k360Desktop?.backups : undefined;
  const [list, setList] = useState<DriveBackup[] | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => { bridge?.list().then(setList).catch(() => setList([])); }, [bridge]);
  if (!bridge) return null;
  const restore = async (b: DriveBackup) => {
    const text = await bridge.read(b.where, b.name).catch(() => null);
    setSure(null);
    try {
      const j = JSON.parse(text ?? "") as StoneDB;
      if (j.v !== 1 || !Array.isArray(j.blocks)) throw new Error();
      replace(j);
      setMsg(`Restored the copy from ${day(b.day)}.`);
    } catch { setMsg("That copy could not be read. Try another day."); }
  };
  const key = (b: DriveBackup) => `${b.where}/${b.name}`;
  return (
    <div className="mt-3 rounded-2xl bg-surface p-4">
      <div className="font-medium">Daily copies</div>
      <p className="mt-0.5 text-[0.84rem] text-ink-3">Sankhya OS copies your records once a day, to this pen drive and to this laptop. The last 7 days are kept in each place.</p>
      {msg && <div className="mt-3"><Note>{msg}</Note></div>}
      {!list ? <p className="mt-3 text-sm text-ink-3">Loading…</p> : !list.length ? <p className="mt-3 text-sm text-ink-3">The first copy is made when Sankhya OS closes today.</p> : (
        <ul className="mt-3 divide-y divide-surface-2">
          {list.map((b) => (
            <li key={key(b)} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              {b.where === "drive" ? <HardDrive size={15} className="text-ink-3" /> : <Laptop size={15} className="text-ink-3" />}
              <span className="font-medium">{day(b.day)}</span>
              <span className="text-[0.82rem] text-ink-3">{b.where === "drive" ? "On the pen drive" : "On this laptop"}</span>
              {sure === key(b)
                ? <span className="ml-auto flex gap-2"><button className="btn btn-quiet btn-sm" onClick={() => setSure(null)}>Cancel</button><button className="btn btn-primary btn-sm" onClick={() => restore(b)}>Yes, go back to this</button></span>
                : <button className="btn btn-quiet btn-sm ml-auto" onClick={() => setSure(key(b))}><RotateCcw size={14} />Restore</button>}
            </li>
          ))}
        </ul>
      )}
      {sure && <div className="mt-2"><Note tone="warn">This replaces what is on the drive now with that day&apos;s copy. Download a backup first if you want to keep today&apos;s entries.</Note></div>}
    </div>
  );
}
