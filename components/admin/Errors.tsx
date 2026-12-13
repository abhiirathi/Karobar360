"use client";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Badge, Note, Seg, Table, type Col } from "@/components/stone/ui";

type Err = { id: string; fingerprint: string; source: "web" | "server" | "pendrive"; message: string; stack: string | null; url: string | null; version: string | null; org_name: string | null; count: number; first_at: string; last_at: string; resolved_at: string | null };
const SRC: Record<Err["source"], string> = { web: "Website / app", server: "Server", pendrive: "Pen drive" };
const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** /admin → Errors: what broke, where, how often. The team is emailed the first time each one appears. */
export default function Errors() {
  const [rows, setRows] = useState<Err[] | null>(null);
  const [err, setErr] = useState("");
  const [show, setShow] = useState<"open" | "all">("open");
  const [open, setOpen] = useState<string | null>(null);
  const load = () => fetch("/api/admin/errors?days=60", { cache: "no-store" }).then(async (r) => {
    const j = await r.json().catch(() => ({}));
    if (r.ok) setRows(((j.errors ?? []) as Err[]).map((e) => ({ ...e, id: e.fingerprint }))); else setErr(j.error === "setup" ? "setup" : "Could not load. Refresh the page.");
  }).catch(() => setErr("Could not load. Refresh the page."));
  useEffect(() => { load(); }, []);
  const resolve = async (fp: string) => { await fetch("/api/admin/error-resolve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fp }) }); load(); };
  if (err === "setup") return <Note>To keep an error log, run <b>db/2026-12-13-errors.sql</b> once in the Supabase SQL editor.</Note>;
  if (err) return <Note tone="neg">{err}</Note>;
  if (!rows) return <p className="text-ink-3">Loading…</p>;
  const openRows = rows.filter((r) => !r.resolved_at);
  const shown = show === "open" ? openRows : rows;
  const cols: Col<Err>[] = [
    { key: "l", label: "Last seen", render: (r) => when(r.last_at), sort: (r) => r.last_at },
    { key: "m", label: "What went wrong", render: (r) => (
      <div className="max-w-xl">
        <button className="text-left font-medium hover:underline" onClick={() => setOpen(open === r.fingerprint ? null : r.fingerprint)}>{r.message}</button>
        <div className="text-[0.78rem] text-ink-3">{[r.url, r.org_name, r.version && `v${r.version}`].filter(Boolean).join(" · ")}</div>
        {open === r.fingerprint && r.stack && <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-surface-2 p-2 text-[0.72rem] leading-snug">{r.stack}</pre>}
      </div>) },
    { key: "s", label: "Where", render: (r) => <Badge tone={r.source === "server" ? "neg" : r.source === "pendrive" ? "warn" : "info"}>{SRC[r.source]}</Badge>, sort: (r) => r.source },
    { key: "c", label: "Times", render: (r) => <span className="num">{r.count}</span>, sort: (r) => r.count },
    { key: "f", label: "First seen", render: (r) => when(r.first_at), sort: (r) => r.first_at },
    { key: "a", label: "", render: (r) => r.resolved_at ? <span className="text-[0.8rem] text-ink-3">Fixed {when(r.resolved_at)}</span> : <button className="btn btn-quiet btn-sm" onClick={() => resolve(r.fingerprint)}><Check size={14} />Mark fixed</button> },
  ];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Seg value={show} onChange={setShow} tabs={[{ key: "open", label: "Open", count: openRows.length }, { key: "all", label: "Last 60 days", count: rows.length }]} />
      </div>
      <Note>Crashes in the website, company app and pen drives (sent when the drive is online), and failed server requests. Each problem is one row; the team is emailed the first time it appears and again if it comes back after being marked fixed. No business records are sent.</Note>
      <div className="mt-3"><Table rows={shown} cols={cols} search={(r) => `${r.message} ${r.url} ${r.org_name}`} empty={show === "open" ? "Nothing open." : "No errors in the last 60 days."} initialSort={{ key: "l", dir: -1 }} /></div>
    </div>
  );
}
