"use client";
import { useEffect, useState } from "react";
import { History, RotateCcw, Save } from "lucide-react";
import { Badge, Note, Table, type Col } from "@/components/stone/ui";

type Org = { id: string; name: string; points: number; last?: string | null };
export type Point = { id: string; kind: "daily" | "manual" | "before-restore"; day: string; bytes: number; by: string | null; at: string };

export const KIND_LABEL: Record<Point["kind"], string> = { daily: "Daily", manual: "Saved by hand", "before-restore": "Before a restore" };
export const when = (s?: string | null) => (s ? new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
export const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

/** /admin → Backups: every company's restore points, to save one or restore one for support. */
export default function Backups() {
  const [orgs, setOrgs] = useState<Org[] | null>(null);
  const [err, setErr] = useState("");
  const [pick, setPick] = useState<Org | null>(null);
  const load = () => fetch("/api/admin/backups", { cache: "no-store" }).then(async (r) => {
    const j = await r.json().catch(() => ({}));
    if (r.ok) setOrgs(j.orgs ?? []); else setErr(j.error === "setup" ? "setup" : "Could not load. Refresh the page.");
  }).catch(() => setErr("Could not load. Refresh the page."));
  useEffect(() => { load(); }, []);
  if (err === "setup") return <Note>To keep restore points, run <b>db/2026-12-13-backups.sql</b> once in the Supabase SQL editor. Until then companies save as before, without restore points.</Note>;
  if (err) return <Note tone="neg">{err}</Note>;
  if (!orgs) return <p className="text-ink-3">Loading…</p>;
  if (pick) return <OrgPoints org={pick} back={() => { setPick(null); load(); }} />;
  const cols: Col<Org>[] = [
    { key: "n", label: "Company", render: (o) => <span className="font-medium">{o.name}</span>, sort: (o) => o.name },
    { key: "p", label: "Restore points", render: (o) => <span className="num">{o.points}</span>, sort: (o) => o.points },
    { key: "l", label: "Latest", render: (o) => when(o.last), sort: (o) => o.last ?? "" },
    { key: "a", label: "", render: (o) => <button className="btn btn-quiet btn-sm" onClick={() => setPick(o)}><History size={14} />Open</button> },
  ];
  return (
    <div>
      <Note>Web and app companies get a restore point each day before their first change (kept 35 days), plus any saved by hand and one before every restore (kept 180 days). A copy of everything also goes off-site every night (GitHub → Actions → Nightly backup). Pen drives keep their own: 7 daily copies on the drive and on the laptop.</Note>
      <div className="mt-3"><Table rows={orgs} cols={cols} search={(o) => o.name} empty="No companies yet." initialSort={{ key: "n", dir: 1 }} /></div>
    </div>
  );
}

function OrgPoints({ org, back }: { org: Org; back: () => void }) {
  const [points, setPoints] = useState<Point[] | null>(null);
  const [msg, setMsg] = useState("");
  const [sure, setSure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => fetch(`/api/admin/backups?org=${org.id}`, { cache: "no-store" }).then((r) => r.json()).then((j) => setPoints(j.points ?? [])).catch(() => setMsg("Could not load."));
  useEffect(() => { load(); }, [org.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (action: "backup-save" | "backup-restore", id?: string) => {
    setBusy(true); setMsg("");
    const r = await fetch(`/api/admin/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ org: org.id, id }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false); setSure(null);
    setMsg(r?.ok ? (action === "backup-save" ? "Restore point saved." : "Restored. The company sees it the next time the app refreshes.") : j?.error ?? "Could not do that.");
    load();
  };
  const cols: Col<Point>[] = [
    { key: "t", label: "Taken", render: (p) => when(p.at), sort: (p) => p.at },
    { key: "k", label: "Kind", render: (p) => <Badge tone={p.kind === "daily" ? undefined : p.kind === "manual" ? "good" : "warn"}>{KIND_LABEL[p.kind]}</Badge> },
    { key: "b", label: "By", render: (p) => p.by ?? "—" },
    { key: "s", label: "Size", render: (p) => <span className="num">{size(p.bytes)}</span>, sort: (p) => p.bytes },
    { key: "r", label: "", render: (p) => sure === p.id
      ? <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act("backup-restore", p.id)}>Yes, restore</button>
      : <button className="btn btn-quiet btn-sm" onClick={() => setSure(p.id)}><RotateCcw size={14} />Restore</button> },
  ];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button className="btn btn-quiet btn-sm" onClick={back}>← All companies</button>
        <h3 className="text-lg font-semibold">{org.name}</h3>
        <button className="btn btn-quiet btn-sm ml-auto" disabled={busy} onClick={() => act("backup-save")}><Save size={14} />Save a restore point now</button>
      </div>
      {msg && <div className="mb-3"><Note>{msg}</Note></div>}
      {sure && <div className="mb-3"><Note tone="warn">Restoring replaces this company&apos;s data with the copy from that time. Their data as it is now is saved first, so this can be undone.</Note></div>}
      {!points ? <p className="text-ink-3">Loading…</p> : <Table rows={points} cols={cols} empty="No restore points yet. The first one is taken before their next change." initialSort={{ key: "t", dir: -1 }} />}
    </div>
  );
}
