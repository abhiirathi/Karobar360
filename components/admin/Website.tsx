"use client";
import { useCallback, useEffect, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Note, Seg, Stat } from "@/components/stone/ui";

/**
 * /admin → Website: the events the site sends to the Meta Pixel, kept in our own database (k_events), so the key
 * numbers of the ads are here without opening Meta: visitors, WhatsApp, calls and enquiries, demo requests and sign-ups, trials,
 * by day, source, campaign, page, city and device. Worked out in the database by k_admin_web_stats.
 */
type Tot = { visitors: number; sessions?: number; pageviews: number; contacts: number; contact_visitors?: number; demos?: number; leads: number; trials: number };
type Day = { day: string; visitors: number; pageviews: number; contacts: number; leads: number; trials: number };
type Src = { source: string; medium: string; visitors: number; contacts: number; leads: number; trials: number };
type Camp = { campaign: string; source: string; visitors: number; contacts: number; leads: number; trials: number };
type Stats = {
  days: number; since: string; first: string | null; total: Tot; previous: Tot; daily: Day[]; sources: Src[]; campaigns: Camp[];
  pages: { path: string; views: number; visitors: number }[]; cities: { city: string; region: string; visitors: number; leads: number }[];
  devices: { device: string; visitors: number }[]; recent: { at: string; event: string; path: string; source: string; city: string; device: string }[];
};

const PIXEL = "https://business.facebook.com/events_manager2/list/pixel/1046209808510999/overview?act=335516146995040";
const RANGES = [{ key: "1", label: "Today" }, { key: "7", label: "7 days" }, { key: "30", label: "30 days" }, { key: "90", label: "90 days" }] as const;
const EVENT: Record<string, string> = { PageView: "Page view", Contact: "WhatsApp, call or enquiry", Lead: "Demo request or sign-up", StartTrial: "Trial started", ViewContent: "Sample company opened" };
const n = (x: number) => x.toLocaleString("en-IN");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : "—");
const dm = (day: string) => new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

/** Change against the period before, e.g. "+40% vs previous 7 days". */
function vs(now: number, before: number, label: string) {
  if (!before) return now ? `New · previous ${label}: 0` : `Previous ${label}: 0`;
  const c = Math.round(((now - before) / before) * 100);
  return `${c > 0 ? "+" : ""}${c}% vs previous ${label}`;
}

export default function Website() {
  const [days, setDays] = useState<(typeof RANGES)[number]["key"]>("30");
  const [s, setS] = useState<Stats | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "setup" | "error">("loading");
  const load = useCallback(async () => {
    setState("loading");
    const r = await fetch(`/api/admin/web?days=${days}`, { cache: "no-store" }).catch(() => null);
    if (r?.status === 501) { setState("setup"); return; }
    if (!r?.ok) { setState("error"); return; }
    setS(await r.json()); setState("ready");
  }, [days]);
  useEffect(() => { load(); }, [load]);

  const label = days === "1" ? "day" : `${days} days`;
  const t = s?.total;
  const p = s?.previous;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Seg value={days} onChange={setDays} tabs={RANGES.map((r) => ({ key: r.key, label: r.label }))} />
        <button className="btn btn-quiet btn-sm" onClick={load}><RefreshCw size={14} />Refresh</button>
        <a className="btn btn-quiet btn-sm ml-auto" href={PIXEL} target="_blank" rel="noreferrer"><ExternalLink size={14} />Meta Events Manager</a>
      </div>

      {state === "setup" && <div className="mt-4"><Note tone="warn">The website events table is not set up yet. Run <span className="num">db/2026-12-12-web-events.sql</span> once in the Supabase SQL editor, then refresh.</Note></div>}
      {state === "error" && <div className="mt-4"><Note tone="neg">Could not load the website numbers. Refresh to try again.</Note></div>}
      {state === "loading" && !s && <p className="mt-6 text-ink-3">Loading…</p>}

      {s && t && p && state !== "setup" && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat label="Visitors" value={n(t.visitors)} sub={vs(t.visitors, p.visitors, label)} />
            <Stat label="Page views" value={n(t.pageviews)} sub={t.visitors ? `${(t.pageviews / t.visitors).toFixed(1)} per visitor` : vs(t.pageviews, p.pageviews, label)} />
            <Stat label="WhatsApp, calls, enquiries" value={n(t.contacts)} sub={`${pct(t.contact_visitors ?? 0, t.visitors)} of visitors`} tone={t.contacts ? "good" : undefined} />
            <Stat label="Demo requests and sign-ups" value={n(t.leads)} sub={`${pct(t.leads, t.visitors)} of visitors`} tone={t.leads ? "good" : undefined} />
            <Stat label="Trials started" value={n(t.trials)} sub={`${pct(t.trials, t.leads)} of leads · ${vs(t.trials, p.trials, label)}`} tone={t.trials ? "good" : undefined} />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card title="Visitors per day" sub="Hover a day for its contacts, leads and trials">
              {s.daily.some((d) => d.visitors) ? (
                <div className="h-[230px]">
                  <ResponsiveContainer>
                    <BarChart data={s.daily} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--surface-2)" />
                      <XAxis dataKey="day" tickFormatter={dm} stroke="var(--ink-3)" fontSize={11} tickLine={false} axisLine={false} minTickGap={18} />
                      <YAxis allowDecimals={false} stroke="var(--ink-3)" fontSize={11} tickLine={false} axisLine={false} width={32} />
                      <Tooltip cursor={{ fill: "var(--surface-2)", opacity: 0.6 }} content={<DayTip />} />
                      <Bar dataKey="visitors" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <Empty first={s.first} />}
            </Card>
            <Card title="Funnel" sub={`Last ${label}`}>
              <Funnel steps={[["Visitors", t.visitors], ["Contacted us or a seller", t.contact_visitors ?? 0], ["Asked for a demo or signed up", t.leads], ["Started the trial", t.trials]]} />
              <p className="mt-3 text-[0.8rem] text-ink-3">Paid accounts and pen drive trials are in the Master sheet. Pen drives never send website events.</p>
            </Card>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card title="Where visitors came from" sub="First page of each visit: UTM tags, ad click, referring site, or direct">
              <Mini head={["Source", "Visitors", "Contacts", "Leads", "Trials"]} rows={s.sources.map((r) => [<span key="s"><span className="font-medium">{r.source}</span>{r.medium && <span className="text-ink-3"> · {r.medium}</span>}</span>, n(r.visitors), n(r.contacts), n(r.leads), n(r.trials)])} />
            </Card>
            <Card title="Campaigns" sub="From utm_campaign on ad and QR links">
              {s.campaigns.length ? <Mini head={["Campaign", "Visitors", "Contacts", "Leads", "Trials"]} rows={s.campaigns.map((r) => [<span key="c"><span className="font-medium">{r.campaign}</span><span className="text-ink-3"> · {r.source}</span></span>, n(r.visitors), n(r.contacts), n(r.leads), n(r.trials)])} />
                : <p className="text-[0.88rem] text-ink-3">No campaign tags yet. Add <span className="num">?utm_source=meta&amp;utm_campaign=kgn_jan&amp;utm_content=photo</span> to ad links, and a different campaign to each QR poster.</p>}
            </Card>
            <Card title="Cities" sub="From the visitor's connection, as Vercel reads it">
              <Mini head={["City", "Visitors", "Leads"]} rows={s.cities.map((r) => [<span key="c">{r.city}{r.region && r.city !== "Unknown" && <span className="text-ink-3"> · {r.region}</span>}</span>, n(r.visitors), n(r.leads)])} />
            </Card>
            <Card title="Pages" sub="Most viewed">
              <Mini head={["Page", "Views", "Visitors"]} rows={s.pages.map((r) => [<span key="p" className="num">{r.path}</span>, n(r.views), n(r.visitors)])} />
              {!!s.devices.length && <p className="mt-3 text-[0.84rem] text-ink-2">Devices: {s.devices.map((d) => `${d.device} ${pct(d.visitors, s.devices.reduce((a, x) => a + x.visitors, 0))}`).join(" · ")}</p>}
            </Card>
          </div>

          <div className="mt-4">
            <Card title="Latest activity" sub="The newest 40 events, any date">
              <Mini head={["When", "Event", "Page", "Source", "City", "Device"]} rows={s.recent.map((r) => [<span key="w" className="num whitespace-nowrap">{when(r.at)}</span>, EVENT[r.event] ?? r.event, <span key="p" className="num">{r.path}</span>, r.source, r.city || "—", r.device])} text={[1, 2, 3, 4, 5]} />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Card({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[22px] bg-surface p-5">
      <div className="font-semibold">{title}</div>
      {sub && <div className="text-[0.8rem] text-ink-3">{sub}</div>}
      <div className="mt-3">{children}</div>
    </div>
  );
}

/** A small table; numbers right-aligned. `text` lists columns (after the first) that hold words, kept on the left. */
function Mini({ head, rows, text = [] }: { head: string[]; rows: React.ReactNode[][]; text?: number[] }) {
  const right = (i: number) => i > 0 && !text.includes(i);
  if (!rows.length) return <p className="text-[0.88rem] text-ink-3">Nothing yet.</p>;
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full text-[0.86rem]">
        <thead><tr className="text-left text-ink-3">{head.map((h, i) => <th key={h} className={`pb-2 font-medium ${i ? "pl-3" : ""} ${right(i) ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-surface-2">{r.map((c, j) => <td key={j} className={`py-1.5 ${j ? "pl-3" : "max-w-[260px] truncate"} ${right(j) ? "num text-right" : ""} ${j && !right(j) ? "whitespace-nowrap" : ""}`}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Funnel({ steps }: { steps: [string, number][] }) {
  const top = Math.max(1, steps[0][1]);
  return (
    <div className="space-y-3">
      {steps.map(([l, v], i) => (
        <div key={l}>
          <div className="flex items-baseline justify-between text-[0.86rem]"><span>{l}</span><span className="num font-semibold">{n(v)}{i > 0 && <span className="ml-2 font-normal text-ink-3">{pct(v, steps[i - 1][1])}</span>}</span></div>
          <div className="mt-1 h-2 rounded-full bg-surface-2"><div className="h-2 rounded-full bg-accent" style={{ width: `${Math.max(v ? 2 : 0, (v / top) * 100)}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

function DayTip({ active, payload }: { active?: boolean; payload?: { payload: Day }[] }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-xl bg-ground px-3 py-2 text-[0.82rem] shadow-lg ring-1 ring-surface-2">
      <div className="font-semibold">{dm(d.day)}</div>
      <div>{n(d.visitors)} visitors · {n(d.pageviews)} page views</div>
      <div>{n(d.contacts)} WhatsApp, calls, enquiries</div>
      <div>{n(d.leads)} demo requests and sign-ups · {n(d.trials)} trials</div>
    </div>
  );
}

function Empty({ first }: { first: string | null }) {
  return <p className="py-10 text-center text-[0.9rem] text-ink-3">{first ? "No visits in this period." : "No visits recorded yet. Numbers appear here as soon as people open sankhyaos.co.in."}</p>;
}
