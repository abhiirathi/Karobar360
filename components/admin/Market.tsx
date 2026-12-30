"use client";
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Badge, Note, Table, type Col } from "@/components/stone/ui";

type Yard = { org: string; slug: string; seenAs: string; name: string; city: string; hidden: boolean; on: boolean; live: boolean; listed: boolean; lots: number; blocks: number; sqft: number; leads: number; won: number; views: number };
const n = (v: number) => v.toLocaleString("en-IN");

/** /admin → Marketplace: the companies on it and how it goes for them, and a switch to take a page down. */
export default function Market() {
  const [rows, setRows] = useState<Yard[] | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState("");
  const load = () => fetch("/api/admin/market", { cache: "no-store" }).then(async (r) => { const j = await r.json().catch(() => ({})); if (r.ok) setRows(j.yards ?? []); else setErr("Could not load the marketplace. Refresh the page."); }).catch(() => setErr("Could not load the marketplace. Refresh the page."));
  useEffect(() => { void load(); }, []);
  const hide = async (y: Yard) => {
    if (!y.hidden && !window.confirm(`Take ${y.name} off the marketplace? Its page and stock stop showing to buyers.`)) return;
    setBusy(y.org);
    await fetch("/api/admin/market-hide", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ org: y.org, hide: !y.hidden }) }).catch(() => {});
    await load(); setBusy("");
  };
  if (err) return <Note tone="neg">{err}</Note>;
  if (!rows) return <p className="text-ink-3">Loading…</p>;
  const cols: Col<Yard & { id: string }>[] = [
    { key: "n", label: "Company", render: (y) => <div><div className="font-medium">{y.name}</div><div className="text-[0.8rem] text-ink-3">{[y.city, `buyers see ${y.seenAs}`].filter(Boolean).join(" · ")}</div></div>, sort: (y) => y.name },
    { key: "s", label: "Page", render: (y) => (y.hidden ? <Badge tone="neg">Taken down</Badge> : y.live ? (y.listed ? <Badge tone="good">Live</Badge> : <Badge tone="warn">Own site only</Badge>) : <Badge>{y.on ? "Account locked" : "Off"}</Badge>), sort: (y) => (y.live ? 0 : 1) },
    { key: "k", label: "Stock shown", render: (y) => <span className="num">{`${n(y.lots)} lots, ${n(y.blocks)} blocks, ${n(y.sqft)} sq ft`}</span>, sort: (y) => y.sqft },
    { key: "v", label: "Views, 30 days", render: (y) => <span className="num">{n(y.views)}</span>, sort: (y) => y.views, align: "right" },
    { key: "l", label: "Enquiries", render: (y) => <span className="num">{y.won ? `${n(y.leads)}, ${n(y.won)} won` : n(y.leads)}</span>, sort: (y) => y.leads, align: "right" },
    { key: "a", label: "", render: (y) => <div className="flex justify-end gap-1.5">{y.live && <a className="btn btn-quiet btn-sm" href={`/marketplace/${y.slug}`} target="_blank" rel="noreferrer"><ExternalLink size={14} />Open</a>}<button className={`btn btn-quiet btn-sm ${y.hidden ? "" : "!text-neg"}`} disabled={busy === y.org} onClick={() => void hide(y)}>{y.hidden ? "Put back" : "Take down"}</button></div> },
  ];
  return (
    <div>
      <Note>Companies switch their own page on in their dashboard (Marketplace → My page), and choose in Settings → Marketplace whether their stock is on the marketplace too (“Own site only” when not). On the marketplace buyers see a supplier number, never the company; its own site keeps its name. Every enquiry is also kept under Requests. Taking a page down hides it from buyers; the company sees a notice.</Note>
      <div className="mt-4"><Table rows={rows.map((y) => ({ ...y, id: y.org }))} cols={cols} empty="No company has opened its page yet." search={(y) => `${y.name} ${y.city} ${y.slug} ${y.seenAs}`} /></div>
    </div>
  );
}
