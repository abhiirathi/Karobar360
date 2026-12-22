"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, Download, KeyRound, LogOut, Plus, RefreshCw } from "lucide-react";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import { PACKS, comboOn, notesWithCombo, notesWithoutCombo, packOfCode, stateOf, type LicenseInfo, type Pack } from "@/lib/license";
import { inWords } from "@/lib/stone/calc";
import { hm, summarize, type UsageLog } from "@/lib/usage";
import Website from "./Website";
import Errors from "./Errors";
import Backups from "./Backups";
import Market from "./Market";
import { Badge, Drawer, F, Filter, Grid, Note, NumIn, Seg, Stat, Table, TextIn, type Col } from "@/components/stone/ui";

type Install = {
  id: string; kind: "web" | "app" | "pendrive" | "desktop"; org_id: string | null; org_name: string | null; serial: string | null; company: string; email: string; phone: string; city: string; version: string; machine: string;
  ref_code: string | null; referrer: { company: string; ref_code: string } | null; referrals: number; trial_start: string; trial_ends: string; license_until: string | null; code: string | null;
  status: "active" | "revoked"; notes: string; first_seen: string; last_seen: string;
  combo_until?: string | null; // web accounts: Combo version (web + pen drive in sync) until
  usage?: UsageLog | null; usage_at?: string | null; // days used, minutes per screen (lib/usage.ts): a drive counts its own, a web account adds up its browsers
};
type Code = { id: string; code: string; days: number; batch: string; note: string; created_by: string; created_at: string; used_by: string | null; used_company: string | null; used_at: string | null; status: "new" | "used" | "revoked" };
type Ref = { id: string; code: string; created_at: string; status: "joined" | "bought"; bought_at: string | null; reward: "" | "discount" | "cashback"; amount: number; paid_at: string | null; note: string; referrer_company: string; referrer_email: string; referrer_phone: string; referrer_since: string; referee_company: string; referee_email: string; referee_phone: string };
type Rules = { refereePct: number; referrerPct: number; cashback: number; cashbackAfter: number };
type Data = { installs: Install[]; codes: Code[]; referrals: Ref[]; rules: Rules };

const EDITION: Record<Install["kind"], string> = { web: "Web", app: "Installed app", pendrive: "Pen drive", desktop: "Desktop" };
/** The offline edition tried in a plain browser registers with a WEB-… id instead of a pen drive serial. */
const isPreview = (i: Install) => !!i.serial?.startsWith("WEB-");
/** A web account on the Combo version (web + pen drive in sync) right now. */
const isCombo = (i: Install) => i.kind === "web" && comboOn(i.combo_until);
/** Combo column: until when, or when it ended. */
const comboText = (i: Install) => (i.kind !== "web" || !i.combo_until ? "" : `${comboOn(i.combo_until) ? "Until" : "Ended"} ${d(`${i.combo_until}T12:00:00+05:30`)}`);
const editionOf = (i: Install) => (isPreview(i) ? "Pen drive edition, tried in a browser" : i.kind === "web" && comboOn(i.combo_until) ? "Combo version" : EDITION[i.kind]);
const d = (s?: string | null) => (s ? new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" }) : "—");
const iso = (s?: string | null) => (s ? s.slice(0, 10) : "");
/** Time of day in India, e.g. "6:40 pm". */
const tm = (s?: string | null) => (s ? new Date(s).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }) : "");
/** Date and time for the sheet downloads, e.g. "2026-11-29 18:40 IST". */
const stamp = (s?: string | null) => {
  if (!s) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(s)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} IST`;
};
/** Date with the time under it, for table cells. */
function When({ at, muted }: { at?: string | null; muted?: boolean }) {
  if (!at) return <span className="text-ink-3">—</span>;
  return <span className="num whitespace-nowrap"><span className={muted ? "text-ink-2" : ""}>{d(at)}</span><span className="block text-[0.76rem] text-ink-3">{tm(at)}</span></span>;
}
const info = (i: Install): LicenseInfo => ({ id: i.id, kind: i.kind, serial: i.serial, company: i.company, trialEnds: i.trial_ends, until: i.license_until, status: i.status });
const phase = (i: Install) => stateOf(info(i));
const PHASE: Record<string, { l: string; t: "good" | "warn" | "neg" | "info" }> = { trial: { l: "Trial", t: "warn" }, paid: { l: "Paid", t: "good" }, expired: { l: "Expired", t: "neg" }, revoked: { l: "Stopped", t: "neg" } };

function csv(name: string, rows: (string | number | null)[][]) {
  const esc = (v: string | number | null) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" }));
  a.download = name;
  a.click();
}

async function post(action: string, body: unknown) {
  const r = await fetch(`/api/admin/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? "Failed");
  return j;
}

export default function Admin({ me }: { me: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"installs" | "website" | "market" | "ledgers" | "codes" | "referrals" | "requests" | "errors" | "backups">("installs");
  const load = useCallback(async (quiet = false) => {
    const r = await fetch("/api/admin/all", { cache: "no-store" }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    if (!j) { if (!quiet) setErr("Could not load. Refresh the page."); return; }
    setData(j);
    setErr("");
  }, []);
  useEffect(() => { load(); }, [load]);
  // Keep the list current while the page is open: whoever is using Sankhya OS now moves to the top by itself.
  useEffect(() => {
    const again = () => { if (document.visibilityState === "visible") load(true); };
    const t = setInterval(again, 60e3);
    document.addEventListener("visibilitychange", again);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", again); };
  }, [load]);
  return (
    <div className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
      <header className="flex items-center gap-3 py-5">
        <Logo />
        <span className="rounded-full bg-surface-2 px-2.5 py-1 text-[0.78rem] font-medium text-ink-2">Admin</span>
        <div className="ml-auto flex items-center gap-2 text-[0.84rem] text-ink-3"><span className="hidden sm:inline">{me}</span><ThemeToggle /><button className="btn btn-quiet btn-sm" onClick={() => load()}><RefreshCw size={14} />Refresh</button><button className="btn btn-quiet btn-sm" onClick={async () => { await fetch("/api/admin/logout", { method: "POST" }); window.location.reload(); }}><LogOut size={14} /><span className="hidden sm:inline">Sign out</span></button></div>
      </header>
      <h1 className="text-[2rem] font-semibold tracking-tight">Installs, codes and referrals</h1>
      <p className="mt-1 text-ink-2">Every company account, installed app and pen drive, with its trial, subscription and referral.</p>
      {err && <div className="mt-4"><Note tone="neg">{err}</Note></div>}
      {data && (
        <>
          <Summary data={data} />
          <ExeCard />
          <UpdatesCard />
          <div className="mt-8"><Seg value={tab} onChange={setTab} tabs={[{ key: "installs", label: "Master sheet", count: data.installs.length }, { key: "website", label: "Website" }, { key: "market", label: "Marketplace" }, { key: "ledgers", label: "Ledgers" }, { key: "codes", label: "Activation codes", count: data.codes.filter((c) => c.status === "new").length }, { key: "referrals", label: "Referrals", count: data.referrals.length }, { key: "requests", label: "Requests" }, { key: "errors", label: "Errors" }, { key: "backups", label: "Backups" }]} /></div>
          <div className="mt-4">
            {tab === "installs" && <Installs data={data} reload={load} />}
            {tab === "website" && <Website />}
            {tab === "ledgers" && <Ledgers data={data} />}
            {tab === "codes" && <Codes data={data} reload={load} />}
            {tab === "referrals" && <Referrals data={data} reload={load} />}
            {tab === "requests" && <Requests />}
            {tab === "errors" && <Errors />}
            {tab === "backups" && <Backups />}
            {tab === "market" && <Market />}
          </div>
        </>
      )}
      {!data && !err && <p className="mt-10 text-ink-3">Loading…</p>}
    </div>
  );
}

type Exe = { runUrl: string; builtAt: string; commit: string; title: string; sizeMB: number; expiresAt: string; canDownload: boolean };

/** The latest pen drive EXE built on GitHub, to download and put on clients' pen drives. */
function ExeCard() {
  const [exe, setExe] = useState<Exe | null | undefined>(undefined);
  const [err, setErr] = useState("");
  useEffect(() => {
    fetch("/api/admin/exe", { cache: "no-store" }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr((j as { error?: string }).error ?? "Could not check the latest build.");
      else setExe((j as { exe: Exe | null }).exe);
    }).catch(() => setErr("Could not check the latest build."));
  }, []);
  return (
    <div className="mt-6 flex flex-wrap items-center gap-4 rounded-[22px] bg-surface p-5">
      <div className="min-w-[240px] flex-1">
        <div className="font-semibold">Pen drive EXE</div>
        {exe === undefined && !err && <div className="text-[0.9rem] text-ink-3">Checking the latest build…</div>}
        {err && <div className="text-[0.9rem] text-neg">{err}</div>}
        {exe === null && <div className="text-[0.9rem] text-ink-2">No build to download. On GitHub, run Actions → Pen drive EXE.</div>}
        {exe && (
          <div className="text-[0.9rem] text-ink-2">
            Built {d(exe.builtAt)} at {tm(exe.builtAt)} from version <span className="num">{exe.commit}</span> · {exe.sizeMB} MB · available till {d(exe.expiresAt)}
            <span className="block text-[0.82rem] text-ink-3">Inside: a SankhyaOS-&lt;version&gt; folder. Copy what is in it onto a new client&apos;s pen drive; they open SankhyaOS.exe. Drives that already have it update themselves (below).</span>
          </div>
        )}
      </div>
      {exe && (exe.canDownload
        ? <a className="btn btn-primary" href="/api/admin/exe-download"><Download size={15} />Download</a>
        : <a className="btn btn-quiet" href={exe.runUrl} target="_blank" rel="noreferrer"><Download size={15} />Download on GitHub</a>)}
    </div>
  );
}

function Summary({ data }: { data: Data }) {
  const ps = data.installs.map(phase);
  const soon = ps.filter((p) => (p.phase === "trial" || p.phase === "paid") && p.daysLeft <= 7).length;
  const by = (k: Install["kind"]) => data.installs.filter((i) => i.kind === k && !isPreview(i)).length;
  const previews = data.installs.filter(isPreview).length;
  const combos = data.installs.filter(isCombo).length;
  return (
    <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Installs" value={data.installs.length} sub={`Web ${by("web") - combos} · Combo ${combos} · app ${by("app")} · pen drive ${by("pendrive") + by("desktop")}${previews ? ` · ${previews} browser preview${previews > 1 ? "s" : ""}` : ""}`} />
      <Stat label="On free trial" value={ps.filter((p) => p.phase === "trial").length} sub={`${soon} end within 7 days`} tone={soon ? "warn" : undefined} />
      <Stat label="Paid" value={ps.filter((p) => p.phase === "paid").length} sub={`${data.codes.filter((c) => c.status === "new").length} unused codes`} tone="good" />
      <Stat label="Expired or stopped" value={ps.filter((p) => p.phase === "expired" || p.phase === "revoked").length} sub={`${data.referrals.filter((r) => r.status === "bought" && r.reward === "cashback" && !r.paid_at).length} cashbacks to pay`} />
    </div>
  );
}

/** A pen drive's admin password, which the drive sends on its first time online (first line of the notes). */
const adminPassOf = (i: Install) => /^Admin password: (\S+)/m.exec(i.notes ?? "")?.[1] ?? "";

/** Pen drives count their own use, also offline, and send it when online. Company accounts send theirs every few minutes. */
const isDrive = (i: Install) => i.kind === "pendrive" || i.kind === "desktop";
const dm = (day: string) => new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const SCREEN: Record<string, string> = { overview: "Overview", market: "Marketplace", inventory: "Inventory", unit: "Processing unit", jobout: "Job work out", stores: "Stores", purchases: "Purchases", sales: "Sales", parties: "Parties", tally: "Tally", settings: "Settings", help: "Help", scan: "Scan", labour: "Labour", ledgers: "Ledgers", trolley: "Trolley planner", team: "Team", services: "Website and services", pricing: "Pricing" };
const screenName = (k: string) => { const [v, t] = k.split("/"); const a = SCREEN[v] ?? v.charAt(0).toUpperCase() + v.slice(1); return t ? `${a} · ${t}` : a; };

/** Master sheet cell: days used in the last 14, and when last used. */
function UsedCell({ i }: { i: Install }) {
  if (!i.usage) return <span className="text-[0.8rem] text-ink-3">No log yet</span>;
  const s = summarize(i.usage, 14);
  return (
    <div className="whitespace-nowrap">
      <span className={s.daysUsed ? "font-medium" : "text-ink-2"}>{s.daysUsed} of 14 days</span>
      <span className="block text-[0.76rem] text-ink-3">{s.lastDay ? `last ${dm(s.lastDay)} · ${hm(s.minutes)}` : "not opened"}</span>
    </div>
  );
}

/** Drawer section: the last 30 days on the drive, or on the web. */
function Usage({ i }: { i: Install }) {
  const s = summarize(i.usage, 30);
  const tone = (m: number, o: number) => (m >= 60 ? "bg-accent" : m >= 15 ? "bg-accent/70" : m > 0 ? "bg-accent/40" : o > 0 ? "bg-accent/20" : "bg-ink/10");
  return (
    <div className="mt-5">
      <div className="font-semibold">Use on the {isDrive(i) ? "drive" : "web"}, last 30 days</div>
      <p className="mt-1 text-[0.86rem] text-ink-2">
        {isDrive(i) ? "Counted on the pen drive, also when it is offline, and sent the next time it is online." : "Counted while someone signed in is using it, on the website or the installed app. Everyone in the company is added up. Sent every few minutes."} Only days, minutes and screens; never their records.
        {i.usage_at ? ` Last sent ${d(i.usage_at)}, ${tm(i.usage_at)}.` : ""}
      </p>
      {!i.usage ? (
        <Note>{!isDrive(i) ? "Nothing received yet. Web accounts are counted from 16 Dec 2026, starting the next time someone in the company opens Sankhya OS." : "Nothing received yet. Only builds made from 6 Dec 2026 count use; older drives need the update published from this page first. A drive that never goes online sends nothing until it does."}</Note>
      ) : (
        <>
          <div className="mt-3 flex gap-[3px]" aria-label={`Used ${s.daysUsed} of the last 30 days`}>
            {s.strip.map((x) => <div key={x.day} title={`${dm(x.day)}: ${x.m || x.o ? `${hm(x.m)} active, opened ${x.o}×` : "not used"}`} className={`h-7 flex-1 rounded-[4px] ${tone(x.m, x.o)}`} />)}
          </div>
          <div className="mt-1 flex justify-between text-[0.74rem] text-ink-3"><span>{dm(s.strip[0].day)}</span><span>Today</span></div>
          <div className="mt-3 grid gap-x-6 gap-y-2 rounded-2xl bg-surface p-4 text-[0.86rem] sm:grid-cols-2">
            <div><span className="text-ink-3">Days used:</span> <span className="num">{s.daysUsed} of 30</span></div>
            <div><span className="text-ink-3">Active time:</span> <span className="num">{hm(s.minutes)}</span></div>
            <div><span className="text-ink-3">Opened:</span> <span className="num">{s.opens} time{s.opens === 1 ? "" : "s"}</span></div>
            <div><span className="text-ink-3">Last used:</span> <span className="num">{s.lastDay ? dm(s.lastDay) : "—"}</span></div>
          </div>
          {s.top.length > 0 && (
            <div className="mt-3">
              <div className="text-[0.82rem] text-ink-3">Most used screens</div>
              <ul className="mt-1.5 space-y-1 text-[0.86rem]">
                {s.top.slice(0, 8).map(([k, m]) => (
                  <li key={k} className="flex items-center gap-3">
                    <span className="w-44 shrink-0 truncate">{screenName(k)}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10"><span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(4, (m / s.top[0][1]) * 100)}%` }} /></span>
                    <span className="num w-20 shrink-0 text-right text-ink-2">{hm(m)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Installs({ data, reload }: { data: Data; reload: () => void }) {
  const [ed, setEd] = useState<"all" | "web" | "combo" | "pendrive">("all");
  const [ph, setPh] = useState<"all" | "trial" | "paid" | "expired">("all");
  const [open, setOpen] = useState<Install | null>(null);
  const rows = data.installs.filter((i) => (ed === "all" || (ed === "combo" ? isCombo(i) : ed === "web" ? (i.kind === "web" && !isCombo(i)) || i.kind === "app" : i.kind === "pendrive" || i.kind === "desktop")) && (ph === "all" || phase(i).phase === ph || (ph === "expired" && phase(i).phase === "revoked")));
  const cols: Col<Install>[] = [
    { key: "c", label: "Company", render: (i) => <div><div className="font-medium">{i.company || i.org_name || "—"}</div><div className="text-[0.78rem] text-ink-3">{editionOf(i)}{i.city ? ` · ${i.city}` : ""}</div></div>, sort: (i) => i.company },
    { key: "e", label: "Contact", render: (i) => <div><div>{i.email || "—"}</div><div className="num text-[0.78rem] text-ink-3">{i.phone}</div></div> },
    { key: "s", label: "Pen drive serial / account", render: (i) => <div><span className="num text-[0.82rem]">{i.serial ?? (i.org_name ? `Account: ${i.org_name}` : "—")}</span>{adminPassOf(i) && <div className="num text-[0.78rem] text-ink-3">Admin password <b className="text-ink">{adminPassOf(i)}</b></div>}</div> },
    { key: "f", label: "Installed", render: (i) => <When at={i.first_seen} />, sort: (i) => i.first_seen },
    { key: "st", label: "Status", render: (i) => { const p = phase(i); return <div><Badge tone={PHASE[p.phase].t}>{PHASE[p.phase].l}</Badge><div className="mt-0.5 text-[0.76rem] text-ink-3">{p.phase === "expired" || p.phase === "revoked" ? `since ${d(p.ends)}` : `${p.daysLeft} d · ${d(p.ends)}`}</div></div>; }, sort: (i) => phase(i).ends },
    { key: "code", label: "Code", render: (i) => <div><span className="num text-[0.8rem]">{i.code ?? "—"}</span>{i.code && <div className="text-[0.76rem] text-ink-3">{packName(i.code)}</div>}</div> },
    { key: "ref", label: "Referral", render: (i) => <div className="text-[0.82rem]"><div className="num">{i.ref_code}</div>{i.referrer && <div className="text-ink-3">by {i.referrer.company || i.referrer.ref_code}</div>}{i.referrals > 0 && <div className="text-accent">{i.referrals} referred</div>}</div> },
    { key: "cb", label: "Combo", render: (i) => (comboText(i) ? <Badge tone={isCombo(i) ? "good" : "warn"}>{comboText(i)}</Badge> : <span className="text-ink-3">—</span>), sort: (i) => (i.kind === "web" ? i.combo_until ?? "" : "") },
    { key: "v", label: "Version", render: (i) => (i.kind === "pendrive" || i.kind === "desktop" ? <span className="num text-[0.82rem]">{i.version || "—"}</span> : <span className="text-ink-3">—</span>), sort: (i) => i.version ?? "" },
    { key: "u", label: "Used", render: (i) => <UsedCell i={i} />, sort: (i) => (i.usage ? summarize(i.usage, 14).daysUsed : -1) },
    { key: "l", label: "Last online", render: (i) => <When at={i.last_seen} muted />, sort: (i) => i.last_seen },
  ];
  const exportCsv = () => csv(`sankhyaos-installs-${new Date().toISOString().slice(0, 10)}.csv`, [
    ["Edition", "Company", "Email", "Phone", "City", "Pen drive serial", "Admin password", "Account", "Installed", "Trial ends", "Paid until", "Status", "Code", "Package", "Own referral code", "Referred by", "Referred", "Version", "Computer", "Last seen online", "Days used (last 14)", "Active minutes (last 14)", "Last used", "Notes", "Combo until"],
    ...data.installs.map((i) => [editionOf(i), i.company, i.email, i.phone, i.city, i.serial, adminPassOf(i), i.org_name, stamp(i.first_seen), stamp(i.trial_ends), stamp(i.license_until), PHASE[phase(i).phase].l, i.code, i.code ? packName(i.code) : "", i.ref_code, i.referrer?.company ?? "", i.referrals, i.version, i.machine, stamp(i.last_seen), ...(() => { if (!i.usage) return ["", "", ""]; const u = summarize(i.usage, 14); return [u.daysUsed, u.minutes, u.lastDay ?? ""]; })(), i.notes, i.kind === "web" ? i.combo_until ?? "" : ""]),
  ]);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Filter label="Edition" value={ed} onChange={setEd} options={[{ key: "all", label: "All" }, { key: "web", label: "Web only" }, { key: "combo", label: "Combo" }, { key: "pendrive", label: "Pen drive" }]} />
        <Filter label="Status" value={ph} onChange={setPh} options={[{ key: "all", label: "Any" }, { key: "trial", label: "Trial" }, { key: "paid", label: "Paid" }, { key: "expired", label: "Expired" }]} />
        <button className="btn btn-quiet btn-sm ml-auto" onClick={exportCsv}><Download size={14} />Download master sheet</button>
      </div>
      <Table rows={rows} cols={cols} onRow={setOpen} search={(i) => `${i.company} ${i.org_name} ${i.email} ${i.phone} ${i.serial} ${i.code} ${i.ref_code} ${i.city}`} empty="No installs yet. They appear when a company account opens Sankhya OS or a pen drive registers." initialSort={{ key: "l", dir: -1 }} />
      {open && <InstallForm i={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
    </div>
  );
}

function InstallForm({ i, onClose, onSaved }: { i: Install; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ company: i.company, email: i.email, phone: i.phone, trial_ends: iso(i.trial_ends), license_until: iso(i.license_until), status: i.status, notes: i.kind === "web" ? notesWithoutCombo(i.notes) : i.notes, combo: iso(i.combo_until) });
  const [err, setErr] = useState("");
  const [token, setToken] = useState("");
  const add = (iso0: string, days: number) => { const t = new Date(Math.max(Date.now(), iso0 ? Date.parse(iso0) : 0) + days * 864e5); return t.toISOString().slice(0, 10); };
  const save = async () => {
    try { await post("install", { id: i.id, ...f, notes: i.kind === "web" ? notesWithCombo(f.notes, f.combo) : f.notes, trial_ends: f.trial_ends ? `${f.trial_ends}T23:59:59+05:30` : null, license_until: f.license_until ? `${f.license_until}T23:59:59+05:30` : null }); onSaved(); } catch (e) { setErr((e as Error).message); }
  };
  const file = async () => { try { const j = await post("token", { id: i.id }); setToken(j.token); } catch (e) { setErr((e as Error).message); } };
  const del = async () => {
    if (!confirm(`Delete "${i.company || i.org_name || "this install"}" for good? Use this for test installs only. It can't be undone.`)) return;
    try { await post("install-delete", { id: i.id }); onSaved(); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <Drawer open wide title={i.company || i.org_name || "Install"} sub={`${editionOf(i)} · installed ${d(i.first_seen)}, ${tm(i.first_seen)} · last online ${d(i.last_seen)}, ${tm(i.last_seen)}`} onClose={onClose}
      footer={<><button className="btn btn-primary" onClick={save}>Save</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}<button className="btn btn-quiet btn-sm ml-auto !text-neg" onClick={del}>Delete install</button></>}>
      <Grid>
        <F label="Company"><TextIn value={f.company} onChange={(v) => setF({ ...f, company: v })} /></F>
        <F label="Email"><TextIn value={f.email} onChange={(v) => setF({ ...f, email: v })} /></F>
        <F label="Phone"><TextIn value={f.phone} onChange={(v) => setF({ ...f, phone: v })} /></F>
        <F label="Status"><select className="field" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Install["status"] })}><option value="active">Active</option><option value="revoked">Stopped (locks it)</option></select></F>
        <F label="Free trial ends" hint={<button type="button" className="underline" onClick={() => setF({ ...f, trial_ends: add(f.trial_ends, 7) })}>Give 7 more days</button>}><TextIn type="date" value={f.trial_ends} onChange={(v) => setF({ ...f, trial_ends: v })} /></F>
        <F label="Paid until" hint={<button type="button" className="underline" onClick={() => setF({ ...f, license_until: add(f.license_until, 365) })}>Add a year</button>}><TextIn type="date" value={f.license_until} onChange={(v) => setF({ ...f, license_until: v })} /></F>
        {i.kind === "web" && <F label="Combo version until" hint={<><button type="button" className="underline" onClick={() => setF({ ...f, combo: add(f.combo, 365) })}>Add a year</button>{f.combo && <> · <button type="button" className="underline" onClick={() => setF({ ...f, combo: "" })}>Switch off</button></>}</>}><TextIn type="date" value={f.combo} onChange={(v) => setF({ ...f, combo: v })} /></F>}
        <F label="Notes" span={2}><TextIn value={f.notes} onChange={(v) => setF({ ...f, notes: v })} placeholder="Paid ₹60,000 by NEFT on 2 Dec, code sent on WhatsApp" /></F>
      </Grid>
      <div className="mt-5 grid gap-x-6 gap-y-2 rounded-2xl bg-surface p-4 text-[0.86rem] sm:grid-cols-2">
        <div><span className="text-ink-3">Installed:</span> <span className="num">{stamp(i.first_seen)}</span></div>
        <div><span className="text-ink-3">Last online:</span> <span className="num">{stamp(i.last_seen)}</span></div>
        <div><span className="text-ink-3">Trial started:</span> <span className="num">{stamp(i.trial_start) || "—"}</span></div>
        <div><span className="text-ink-3">Trial ends:</span> <span className="num">{stamp(i.trial_ends)}</span></div>
        {i.license_until && <div><span className="text-ink-3">Paid until:</span> <span className="num">{stamp(i.license_until)}</span></div>}
        <div><span className="text-ink-3">Pen drive serial:</span> <span className="num">{i.serial ?? "—"}</span></div>
        <div><span className="text-ink-3">Account:</span> {i.org_name ?? "—"}</div>
        <div><span className="text-ink-3">Code used:</span> <span className="num">{i.code ?? "—"}</span>{i.code && <span className="text-ink-3"> · {packName(i.code)} package</span>}</div>
        <div><span className="text-ink-3">Own referral code:</span> <span className="num">{i.ref_code}</span></div>
        <div><span className="text-ink-3">Referred by:</span> {i.referrer?.company ?? "—"}</div>
        <div><span className="text-ink-3">Version · computer:</span> {[i.version, i.machine].filter(Boolean).join(" · ") || "—"}</div>
      </div>
      <Usage i={i} />
      {i.serial && (
        <div className="mt-5">
          <div className="font-semibold">Licence file for a drive that cannot go online</div>
          <p className="mt-1 text-[0.86rem] text-ink-2">Save first, then make the file. The customer pastes it in the activation box on the pen drive. It only works on this drive.</p>
          <button className="btn btn-quiet btn-sm mt-2" onClick={file}><KeyRound size={14} />Make licence file</button>
          {token && <div className="mt-2"><textarea readOnly className="field num h-28 text-[0.72rem]" value={token} /><button className="btn btn-quiet btn-sm mt-1" onClick={() => navigator.clipboard?.writeText(token)}><Copy size={14} />Copy</button></div>}
        </div>
      )}
    </Drawer>
  );
}

function Codes({ data, reload }: { data: Data; reload: () => void }) {
  const [make, setMake] = useState(false);
  const [made, setMade] = useState<string[] | null>(null);
  const [show, setShow] = useState<"new" | "used" | "all">("new");
  const rows = data.codes.filter((c) => show === "all" || c.status === show || (show === "used" && c.status === "revoked"));
  const cols: Col<Code>[] = [
    { key: "c", label: "Code", render: (c) => <span className="num font-medium tracking-wide">{c.code}</span>, sort: (c) => c.code },
    { key: "p", label: "Package", render: (c) => packName(c.code), sort: (c) => packName(c.code) },
    { key: "d", label: "Opens for", align: "right", render: (c) => `${c.days} days` },
    { key: "b", label: "Batch", render: (c) => <div><div>{c.batch || "—"}</div>{c.note && <div className="text-[0.78rem] text-ink-3">{c.note}</div>}</div>, sort: (c) => c.batch },
    { key: "m", label: "Made", render: (c) => <When at={c.created_at} />, sort: (c) => c.created_at },
    { key: "s", label: "Status", render: (c) => <Badge tone={c.status === "new" ? "info" : c.status === "used" ? "good" : "neg"}>{c.status === "new" ? "Not used" : c.status === "used" ? "Used" : "Cancelled"}</Badge> },
    { key: "u", label: "Used by", render: (c) => (c.used_company ? <div><div>{c.used_company}</div><div className="num text-[0.78rem] text-ink-3">{d(c.used_at)} · {tm(c.used_at)}</div></div> : "—") },
    { key: "a", label: "", render: (c) => (c.status === "new" ? <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}><button className="btn btn-quiet btn-sm !px-2" aria-label="Copy" onClick={() => navigator.clipboard?.writeText(c.code)}><Copy size={13} /></button><button className="btn btn-quiet btn-sm !text-neg" onClick={async () => { await post("revoke-code", { id: c.id }); reload(); }}>Cancel</button></div> : null) },
  ];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Seg value={show} onChange={setShow} tabs={[{ key: "new", label: "Not used", count: data.codes.filter((c) => c.status === "new").length }, { key: "used", label: "Used or cancelled" }, { key: "all", label: "All", count: data.codes.length }]} />
        <button className="btn btn-quiet btn-sm ml-auto" onClick={() => csv(`sankhyaos-codes-${new Date().toISOString().slice(0, 10)}.csv`, [["Code", "Package", "Days", "Batch", "Note", "Status", "Used by", "Used on", "Made"], ...data.codes.map((c) => [c.code, packName(c.code), c.days, c.batch, c.note, c.status, c.used_company, stamp(c.used_at), stamp(c.created_at)])])}><Download size={14} />Download</button>
        <button className="btn btn-primary btn-sm" onClick={() => setMake(true)}><Plus size={14} />Make codes</button>
      </div>
      <Note>Each code works once, on one account or pen drive, and opens Sankhya OS for its days. Entered during the free trial, the year starts when the trial ends; entered later, from the day it is entered, or from the end of the current paid year if that is later. Print them on the card inside each pen drive box, or send one on WhatsApp after payment. Pen drive packages: Silver (up to 2 firms of one type), Gold (up to 4 firms, at most 2 types), Platinum (unlimited firms, any of mine, manufacturing and distribution). The letter after K360- is the package; codes of three groups were made before packages and open Platinum.</Note>
      <div className="mt-3"><Table rows={rows} cols={cols} search={(c) => `${c.code} ${packName(c.code)} ${c.batch} ${c.note} ${c.used_company ?? ""}`} empty="No codes here." /></div>
      {make && <MakeCodes onClose={() => setMake(false)} onMade={(c) => { setMake(false); setMade(c); reload(); }} />}
      {made && (
        <Drawer open title={`${made.length} new code${made.length > 1 ? "s" : ""}`} sub="Copy them now or download the list for printing." onClose={() => setMade(null)}
          footer={<><button className="btn btn-primary" onClick={() => navigator.clipboard?.writeText(made.join("\n"))}><Copy size={15} />Copy all</button><button className="btn btn-quiet" onClick={() => csv("sankhyaos-new-codes.csv", [["Code"], ...made.map((c) => [c])])}><Download size={15} />Download</button><button className="btn btn-quiet" onClick={() => setMade(null)}>Done</button></>}>
          <ul className="num grid gap-1.5 sm:grid-cols-2">{made.map((c) => <li key={c} className="whitespace-nowrap rounded-xl bg-surface px-3 py-2 text-[0.86rem] font-medium tracking-wide">{c}</li>)}</ul>
        </Drawer>
      )}
    </div>
  );
}

function MakeCodes({ onClose, onMade }: { onClose: () => void; onMade: (codes: string[]) => void }) {
  const [f, setF] = useState<{ count: number; days: number; batch: string; note: string; pack: Pack }>({ count: 10, days: 365, batch: "", note: "", pack: "silver" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    if (!(f.count >= 1 && f.count <= 500)) return setErr("Make between 1 and 500 at a time.");
    setBusy(true);
    try { const j = await post("codes", f); onMade(j.codes); } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Drawer open title="Make activation codes" onClose={onClose} footer={<><button className="btn btn-primary" disabled={busy} onClick={go}>{busy ? "Making…" : `Make ${f.count}`}</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}</>}>
      <Grid>
        <F label="Package" span={2} hint={PACKS[f.pack].about}>
          <div className="flex flex-wrap gap-1.5">{(Object.keys(PACKS) as Pack[]).map((p) => <button key={p} type="button" className="chip" data-on={f.pack === p} onClick={() => setF({ ...f, pack: p })}>{PACKS[p].label}</button>)}</div>
        </F>
        <F label="How many"><NumIn value={f.count} onChange={(v) => setF({ ...f, count: Math.round(v) })} /></F>
        <F label="Opens Sankhya OS for" hint="365 = one year"><NumIn value={f.days} onChange={(v) => setF({ ...f, days: Math.round(v) })} suffix="days" /></F>
        <F label="Batch" span={2} hint="To find them later, e.g. the pen drive lot"><TextIn value={f.batch} onChange={(v) => setF({ ...f, batch: v })} placeholder="Pen drives · Kishangarh · Dec 2026" /></F>
        <F label="Note" span={2}><TextIn value={f.note} onChange={(v) => setF({ ...f, note: v })} placeholder="₹60,000 a year plan" /></F>
      </Grid>
    </Drawer>
  );
}

/** When a referrer's cashback becomes payable: once they have used Sankhya OS for the rule's days. */
const cashbackFrom = (x: Ref, r: Rules) => Date.parse(x.referrer_since) + r.cashbackAfter * 864e5;

function Referrals({ data, reload }: { data: Data; reload: () => void }) {
  const [r, setR] = useState<Rules>(data.rules);
  const [saved, setSaved] = useState(false);
  const [open, setOpen] = useState<Ref | null>(null);
  const totals = useMemo(() => ({ due: data.referrals.filter((x) => x.status === "bought" && x.reward === "cashback" && !x.paid_at).reduce((a, x) => a + Number(x.amount || data.rules.cashback), 0) }), [data]);
  const cols: Col<Ref>[] = [
    { key: "a", label: "Referred by", render: (x) => <div><div className="font-medium">{x.referrer_company || "—"}</div><div className="text-[0.78rem] text-ink-3">{x.referrer_phone || x.referrer_email} · using since {d(x.referrer_since)}</div></div> },
    { key: "b", label: "New customer", render: (x) => <div><div className="font-medium">{x.referee_company || "—"}</div><div className="text-[0.78rem] text-ink-3">{x.referee_phone || x.referee_email}</div></div> },
    { key: "c", label: "Code", render: (x) => <span className="num text-[0.82rem]">{x.code}</span> },
    { key: "j", label: "Joined", render: (x) => <When at={x.created_at} />, sort: (x) => x.created_at },
    { key: "s", label: "Status", render: (x) => <div><Badge tone={x.status === "bought" ? "good" : "warn"}>{x.status === "bought" ? `Bought ${d(x.bought_at)}` : "On trial"}</Badge>{x.status === "joined" && <div className="mt-0.5 text-[0.76rem] text-ink-3">Give {data.rules.refereePct}% off when they buy</div>}</div> },
    { key: "r", label: "Reward to referrer", render: (x) => (x.status !== "bought" ? <span className="text-ink-3">After they buy</span> : <div><div>{x.reward === "discount" ? `${data.rules.referrerPct}% off renewal (old rule)` : `Cashback ₹${Number(x.amount || data.rules.cashback).toLocaleString("en-IN")}`}</div><div className={`text-[0.76rem] ${x.paid_at ? "text-accent" : "text-warn"}`}>{x.paid_at ? `Given ${d(x.paid_at)}` : cashbackFrom(x, data.rules) > Date.now() ? `Due ${d(new Date(cashbackFrom(x, data.rules)).toISOString())}, after ${data.rules.cashbackAfter} days of use` : "To give"}</div></div>) },
  ];
  const [ruleErr, setRuleErr] = useState("");
  const saveRules = async () => {
    setRuleErr("");
    try { await post("rules", r); setSaved(true); setTimeout(() => setSaved(false), 1500); reload(); }
    catch (e) { setRuleErr((e as Error).message); setR(data.rules); }
  };
  return (
    <div>
      <div className="rounded-2xl bg-surface p-5">
        <div className="font-semibold">Referral rules</div>
        <p className="mt-1 text-[0.86rem] text-ink-2">Every account and pen drive gets its own code (Plan and referrals in the app). Each code can be used by one new customer only. That customer gets the discount; when they buy, the referrer earns the cashback, paid once the referrer has used Sankhya OS for the days below.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <F label="New customer's discount"><NumIn value={r.refereePct} onChange={(v) => setR({ ...r, refereePct: v })} suffix="%" /></F>
          <F label="Cashback to referrer"><NumIn value={r.cashback} onChange={(v) => setR({ ...r, cashback: v })} suffix="₹" /></F>
          <F label="Cashback after using it for"><NumIn value={r.cashbackAfter} onChange={(v) => setR({ ...r, cashbackAfter: v })} suffix="days" /></F>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3"><button className="btn btn-primary btn-sm" onClick={saveRules}>{saved ? "Saved" : "Save rules"}</button>{ruleErr && <span className="text-sm text-neg" role="alert">{ruleErr} The saved rules are shown again.</span>}</div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="text-[0.9rem] text-ink-2">Cashback still to pay: <b className="num text-ink">₹{totals.due.toLocaleString("en-IN")}</b></span>
        <button className="btn btn-quiet btn-sm ml-auto" onClick={() => csv("sankhyaos-referrals.csv", [["Referrer", "Referrer phone", "Referrer email", "Referrer since", "New customer", "Phone", "Email", "Code", "Joined", "Status", "Bought", "Reward", "Amount", "Given on", "Note"], ...data.referrals.map((x) => [x.referrer_company, x.referrer_phone, x.referrer_email, stamp(x.referrer_since), x.referee_company, x.referee_phone, x.referee_email, x.code, stamp(x.created_at), x.status, stamp(x.bought_at), x.reward, x.amount, stamp(x.paid_at), x.note])])}><Download size={14} />Download</button>
      </div>
      <div className="mt-3"><Table rows={data.referrals} cols={cols} onRow={setOpen} empty="No referrals yet." /></div>
      {open && <RefForm x={open} rules={data.rules} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
    </div>
  );
}

function RefForm({ x, rules, onClose, onSaved }: { x: Ref; rules: Rules; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ reward: x.reward || "cashback", amount: Number(x.amount) || (x.reward !== "discount" ? rules.cashback : 0), paid: !!x.paid_at, note: x.note });
  return (
    <Drawer open title={`${x.referrer_company} → ${x.referee_company}`} sub={x.status === "bought" ? `Bought ${d(x.bought_at)}` : "New customer still on trial"} onClose={onClose}
      footer={<><button className="btn btn-primary" onClick={async () => { await post("referral", { id: x.id, ...f }); onSaved(); }}>Save</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button></>}>
      <Grid>
        <F label="Reward"><select className="field" value={f.reward} onChange={(e) => setF({ ...f, reward: e.target.value as "discount" | "cashback", amount: e.target.value === "cashback" ? f.amount || rules.cashback : f.amount })}><option value="cashback">Cashback</option><option value="discount">{rules.referrerPct}% off renewal (old rule)</option></select></F>
        {f.reward === "cashback" && <F label="Cashback amount"><NumIn value={f.amount} onChange={(v) => setF({ ...f, amount: v })} suffix="₹" /></F>}
        <F label="Given" span={2} box><label className="flex items-center gap-2 text-[0.9rem]"><input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={f.paid} onChange={(e) => setF({ ...f, paid: e.target.checked })} />{f.reward === "cashback" ? "Cashback paid" : "Discount given on renewal"}</label></F>
        <F label="Note" span={2}><TextIn value={f.note} onChange={(v) => setF({ ...f, note: v })} placeholder="Paid by UPI, ref …" /></F>
      </Grid>
    </Drawer>
  );
}

/** Package a code opens: from its first letter; codes made before packages open everything (Platinum). */
function packName(code: string) {
  const p = packOfCode(code);
  return p ? PACKS[p].label : "Platinum (old code)";
}

type Req = { id: string; kind: string; name: string; company: string; phone: string; email: string; message: string; details?: Record<string, string> | null; created_at: string; emailed?: boolean };
const REQ_KIND: Record<string, string> = { contact: "Contact", market: "Marketplace", quote: "Quote / demo", website: "Website", gbp: "Google Business Profile", photos: "Slab photo shoot", whatsapp: "WhatsApp Business", setup: "Data setup", training: "Training", custom: "Custom feature" };

/** Contact and service requests from the website, company accounts and pen drives (they are also emailed). */
function Requests() {
  const [rows, setRows] = useState<Req[] | null>(null);
  const [err, setErr] = useState("");
  const [show, setShow] = useState<"all" | "pen">("all");
  useEffect(() => {
    fetch("/api/admin/requests", { cache: "no-store" }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (r.ok) setRows(j.requests ?? []); else setErr(j.error === "setup" ? "setup" : "Could not load the requests. Refresh the page.");
    }).catch(() => setErr("Could not load the requests. Refresh the page."));
  }, []);
  if (err === "setup") return <Note>To list requests here, run <b>db/2026-11-30-admin-requests.sql</b> once in the Supabase SQL editor. Until then every request still reaches the team email.</Note>;
  if (err) return <Note tone="neg">{err}</Note>;
  if (!rows) return <p className="text-ink-3">Loading…</p>;
  const from = (r: Req) => r.details?.["Sent from"] ?? "";
  const pen = (r: Req) => from(r).startsWith("Pen drive");
  const shown = rows.filter((r) => show === "all" || pen(r));
  const extra = (r: Req) => Object.entries(r.details ?? {}).filter(([k]) => k !== "Sent from");
  const cols: Col<Req>[] = [
    { key: "t", label: "When", render: (r) => <When at={r.created_at} />, sort: (r) => r.created_at },
    { key: "k", label: "Request", render: (r) => <div><div className="font-medium">{REQ_KIND[r.kind] ?? r.kind}</div>{pen(r) ? <Badge tone="warn">Pen drive</Badge> : <span className="text-[0.76rem] text-ink-3">Website</span>}</div>, sort: (r) => r.kind },
    { key: "w", label: "From", render: (r) => <div><div>{r.name}{r.company ? ` · ${r.company}` : ""}</div><div className="num text-[0.78rem] text-ink-3">{[r.phone, r.email].filter(Boolean).join(" · ")}</div>{pen(r) && <div className="text-[0.76rem] text-ink-3">{from(r).replace(/^Pen drive · /, "")}</div>}</div> },
    { key: "m", label: "Message", render: (r) => <div className="max-w-md text-[0.84rem]"><div className="whitespace-pre-wrap">{r.message || "—"}</div>{extra(r).map(([k, v]) => <div key={k} className="text-ink-3">{k}: {v}</div>)}</div> },
    { key: "e", label: "Emailed", render: (r) => (r.emailed === false ? <Badge tone="neg">Not yet</Badge> : <Badge tone="good">Yes</Badge>) },
  ];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Seg value={show} onChange={setShow} tabs={[{ key: "all", label: "All", count: rows.length }, { key: "pen", label: "From pen drives", count: rows.filter(pen).length }]} />
        <button className="btn btn-quiet btn-sm ml-auto" onClick={() => csv(`sankhyaos-requests-${new Date().toISOString().slice(0, 10)}.csv`, [["When", "Request", "Name", "Company", "Mobile", "Email", "Sent from", "Message", "Details", "Emailed"], ...rows.map((r) => [stamp(r.created_at), REQ_KIND[r.kind] ?? r.kind, r.name, r.company, r.phone, r.email, from(r) || "Website", r.message, extra(r).map(([k, v]) => `${k}: ${v}`).join("; "), r.emailed === false ? "No" : "Yes"])])}><Download size={14} />Download</button>
      </div>
      <Note>Contact us and every Request button, from the website, company accounts and pen drives. Pen drive requests name the company and the drive&apos;s serial; a drive with no internet sends the same on WhatsApp to +91 7728070898 instead, so those don&apos;t appear here.</Note>
      <div className="mt-3"><Table rows={shown} cols={cols} search={(r) => `${r.name} ${r.company} ${r.phone} ${r.email} ${r.message} ${from(r)}`} empty="No requests yet." initialSort={{ key: "t", dir: -1 }} /></div>
    </div>
  );
}

type UpdBuild = { runId: number; version: string; builtAt: string; commit: string; title: string; runUrl: string; sizeMB: number; expiresAt: string };
type UpdInfo = { current: { version: string; notes: string; publishedAt: string; url: string; size: number } | null; builds: UpdBuild[] | null; storage: boolean; token: boolean };

/**
 * Pen drive updates: publish a build, and the drives offer it ("Update now" when online, or the update file
 * given to them). Drives on an older version show in the master sheet's Version column.
 */
function UpdatesCard() {
  const [info, setInfo] = useState<UpdInfo | null>(null);
  const [err, setErr] = useState("");
  const [pick, setPick] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const load = useCallback(() => {
    fetch("/api/admin/updates", { cache: "no-store" }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr("Could not load the updates."); return; }
      setInfo(j as UpdInfo);
      setPick((p) => p ?? (j as UpdInfo).builds?.[0]?.runId ?? null);
    }).catch(() => setErr("Could not load the updates."));
  }, []);
  useEffect(() => { load(); }, [load]);
  const b = info?.builds?.find((x) => x.runId === pick);
  const go = async () => {
    if (!b) return;
    setBusy(true); setMsg("");
    try { const j = await post("publish-update", { runId: b.runId, notes }); setMsg(`Version ${j.version} is published. Pen drives offer it the next time they are online.`); setNotes(""); load(); }
    catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="mt-3 rounded-[22px] bg-surface p-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-[240px] flex-1">
          <div className="font-semibold">Pen drive updates</div>
          {err && <div className="text-[0.9rem] text-neg">{err}</div>}
          {!info && !err && <div className="text-[0.9rem] text-ink-3">Loading…</div>}
          {info && (info.current
            ? <div className="text-[0.9rem] text-ink-2">Published now: <b className="num text-ink">{info.current.version}</b> on {d(info.current.publishedAt)}{info.current.notes ? ` · ${info.current.notes}` : ""}</div>
            : <div className="text-[0.9rem] text-ink-2">Nothing published yet. Drives keep the version they have.</div>)}
        </div>
        {info?.current && <a className="btn btn-quiet btn-sm" href={info.current.url}><Download size={14} />Update file for offline drives ({Math.round(info.current.size / 1e6)} MB)</a>}
      </div>
      {info && !info.token && <div className="mt-3"><Note tone="warn">Add K360_GITHUB_TOKEN on Vercel (GitHub token with Actions: Read and Contents: Read and write): publishing fetches the build from GitHub and saves the update as a GitHub release.</Note></div>}
      {info?.builds && info.builds.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-end">
          <div className="text-sm"><span className="mb-1 block font-medium">Latest build</span><div className="field num">{info.builds[0].version} · {d(info.builds[0].builtAt)} · {info.builds[0].commit}</div></div>
          <label className="block text-sm"><span className="mb-1 block font-medium">What&apos;s new (shown to clients)</span>
            <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Faster start, GST invoice fix" maxLength={500} />
          </label>
          <button className="btn btn-primary" disabled={busy || !b || !info.storage || !info.token || info.current?.version === b?.version} onClick={go}>{busy ? "Publishing… (about a minute)" : info.current?.version === b?.version ? "Already published" : `Publish ${b?.version ?? ""}`}</button>
        </div>
      )}
      {info?.builds?.length === 0 && <p className="mt-3 text-[0.86rem] text-ink-3">No build with an update package yet. On GitHub, run Actions → Pen drive EXE.</p>}
      {msg && <p className="mt-3 text-[0.88rem] text-ink-2">{msg}</p>}
      <p className="mt-3 text-[0.8rem] text-ink-3">Updates replace only the program. Each drive backs up its data before installing, keeps its records and licence, and goes back to its previous version by itself if the new one does not open. Drives with the first versions (1.0.0) need Version 3 copied on once; after that they update themselves.</p>
    </div>
  );
}

// ─── Ledgers: what each paying customer was billed, what they paid, what is due ───

type LEntry = { id: string; invoice_no?: string | null; install_id: string; kind: "bill" | "receipt" | "credit"; date: string; pack: Pack | null; period_from: string | null; period_to: string | null; mrp: number; discount_pct: number; amount: number; mode: string; ref: string; note: string; created_by: string; created_at: string };
type Prices = Record<Pack, number>;
type Seller = { name: string; address: string; phone: string; email: string; pan: string; bank: string; note: string };
const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const KIND_LABEL: Record<LEntry["kind"], string> = { bill: "Invoice", receipt: "Receipt", credit: "Credit note" };
const MODES = ["Bank transfer", "UPI", "Cheque", "Cash"];
const packOf = (i: Install): Pack => packOfCode(i.code) ?? "platinum";
const addYear = (iso0: string, days: number) => new Date(Date.parse(iso0) + days * 864e5).toISOString().slice(0, 10);

type LRow = { i: Install; entries: LEntry[]; billed: number; received: number; balance: number; unbilled: boolean };

/** Every customer who has bought (an activation code used) or has an entry, with their bills, receipts and balance. */
function Ledgers({ data }: { data: Data }) {
  const [entries, setEntries] = useState<LEntry[] | null>(null);
  const [prices, setPrices] = useState<Prices | null>(null);
  const [seller, setSeller] = useState<Seller | null>(null);
  const [setup, setSetup] = useState(false);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/ledger", { cache: "no-store" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (j.prices) setPrices((p) => p ?? j.prices);
    if (j.seller) setSeller((s) => s ?? j.seller);
    if (r?.status === 501) { setSetup(true); setEntries([]); return; }
    if (!r?.ok) { setErr("Could not load the ledgers. Refresh the page."); return; }
    setSetup(false); setErr(""); setEntries(j.entries ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);
  const rows = useMemo<LRow[]>(() => {
    if (!entries) return [];
    const by = new Map<string, LEntry[]>();
    for (const e of entries) by.set(e.install_id, [...(by.get(e.install_id) ?? []), e]);
    return data.installs.filter((i) => !isPreview(i) && (i.code || by.has(i.id))).map((i) => {
      const es = by.get(i.id) ?? [];
      const billed = es.filter((e) => e.kind === "bill").reduce((a, e) => a + Number(e.amount), 0);
      const received = es.filter((e) => e.kind !== "bill").reduce((a, e) => a + Number(e.amount), 0);
      // The current paid period has no bill yet.
      const unbilled = !!i.license_until && !es.some((e) => e.kind === "bill" && e.period_to && e.period_to >= iso(i.license_until).slice(0, 10) && e.period_from && e.period_from <= iso(i.license_until).slice(0, 10));
      return { i, entries: es, billed, received, balance: billed - received, unbilled };
    }).sort((a, b) => b.balance - a.balance);
  }, [entries, data.installs]);
  const tot = rows.reduce((a, r) => ({ billed: a.billed + r.billed, received: a.received + r.received, due: a.due + Math.max(0, r.balance), unbilled: a.unbilled + (r.unbilled ? 1 : 0) }), { billed: 0, received: 0, due: 0, unbilled: 0 });
  const cols: Col<LRow & { id: string }>[] = [
    { key: "c", label: "Customer", render: (r) => <div><div className="font-medium">{r.i.company || "—"}</div><div className="text-[0.78rem] text-ink-3">{[EDITION[r.i.kind], r.i.phone || r.i.email].filter(Boolean).join(" · ")}</div></div>, sort: (r) => r.i.company },
    { key: "p", label: "Package", render: (r) => <div><div>{PACKS[packOf(r.i)].label}</div><div className="text-[0.78rem] text-ink-3">{r.i.license_until ? `paid until ${d(r.i.license_until)}` : "—"}</div></div> },
    { key: "b", label: "Billed", align: "right", render: (r) => rupees(r.billed), sort: (r) => r.billed },
    { key: "r", label: "Received", align: "right", render: (r) => rupees(r.received), sort: (r) => r.received },
    { key: "d", label: "Due", align: "right", render: (r) => <span className={`font-semibold ${r.balance < 0 ? "text-accent" : ""}`}>{r.balance < 0 ? `${rupees(-r.balance)} advance` : rupees(r.balance)}</span>, sort: (r) => r.balance },
    { key: "s", label: "", render: (r) => (r.unbilled ? <Badge tone="warn">Invoice not made</Badge> : r.balance >= 1 ? <Badge tone="neg">Due</Badge> : <Badge tone="good">Settled</Badge>) },
  ];
  const exportAll = () => csv(`sankhyaos-customer-ledgers-${new Date().toISOString().slice(0, 10)}.csv`, [
    ["Customer", "Edition", "Phone", "Email", "Date", "Entry", "Package", "Period from", "Period to", "MRP", "Discount %", "Debit", "Credit", "Balance", "Mode", "Ref", "Note"],
    ...rows.flatMap((r) => { let run = 0; return r.entries.map((e) => { run += e.kind === "bill" ? Number(e.amount) : -Number(e.amount); return [r.i.company, EDITION[r.i.kind], r.i.phone, r.i.email, e.date, KIND_LABEL[e.kind], e.pack ? PACKS[e.pack].label : "", e.period_from ?? "", e.period_to ?? "", e.kind === "bill" ? e.mrp : "", e.kind === "bill" ? e.discount_pct : "", e.kind === "bill" ? e.amount : "", e.kind === "bill" ? "" : e.amount, run, e.mode, e.ref, e.note]; }); }),
  ]);
  const cur = rows.find((r) => r.i.id === open);
  return (
    <div>
      {prices && <PricesCard prices={prices} onSaved={setPrices} />}
      {seller && <SellerCard seller={seller} onSaved={setSeller} />}
      {setup && <div className="mt-4"><Note tone="warn">Run <b>db/2026-12-01-admin-ledgers.sql</b> once in the Supabase SQL editor to start keeping ledgers. MRPs can be saved already.</Note></div>}
      {err && <div className="mt-4"><Note tone="neg">{err}</Note></div>}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Billed" value={rupees(tot.billed)} sub={`${rows.length} paying customer${rows.length === 1 ? "" : "s"}`} />
        <Stat label="Received" value={rupees(tot.received)} />
        <Stat label="Due" value={rupees(tot.due)} tone={tot.due >= 1 ? "warn" : "good"} />
        <Stat label="Invoices not made" value={`${tot.unbilled}`} sub="Paid period with no invoice" tone={tot.unbilled ? "warn" : undefined} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="text-[0.86rem] text-ink-3">Click a customer for the statement, to create an invoice or record a receipt.</span>
        <button className="btn btn-quiet btn-sm ml-auto" onClick={exportAll} disabled={!rows.length}><Download size={14} />Download</button>
      </div>
      <div className="mt-3"><Table rows={rows.map((r) => ({ ...r, id: r.i.id }))} cols={cols} onRow={(r) => setOpen(r.i.id)} empty={entries ? "No paying customer yet. Customers show here once they activate with a code." : "Loading…"} /></div>
      {cur && prices && seller && <Statement row={cur} prices={prices} seller={seller} canWrite={!setup} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}

/** The yearly MRP of each package; a bill starts from it and the admin gives a discount in %. */
function PricesCard({ prices, onSaved }: { prices: Prices; onSaved: (p: Prices) => void }) {
  const [p, setP] = useState<Prices>(prices);
  const [msg, setMsg] = useState("");
  const save = async () => { try { await post("prices", p); onSaved(p); setMsg("Saved"); setTimeout(() => setMsg(""), 1500); } catch (e) { setMsg((e as Error).message); } };
  return (
    <div className="rounded-2xl bg-surface p-5">
      <div className="font-semibold">Package MRP, one year</div>
      <div className="mt-3 grid gap-3 sm:grid-cols-4">
        {(["silver", "gold", "platinum"] as Pack[]).map((k) => <F key={k} label={PACKS[k].label}><NumIn value={p[k]} onChange={(v) => setP({ ...p, [k]: v })} suffix="₹" /></F>)}
        <div className="flex items-end gap-3"><button className="btn btn-primary btn-sm" onClick={save}>Save MRP</button>{msg && <span className="text-sm text-ink-2">{msg}</span>}</div>
      </div>
      <p className="mt-2 text-[0.8rem] text-ink-3">New invoices start at these. Invoices already made keep their own amount.</p>
    </div>
  );
}

/** One customer's statement with running balance, and the forms for a bill, a receipt or a credit note. */
function Statement({ row, prices, seller, canWrite, onClose, onChanged }: { row: LRow; prices: Prices; seller: Seller; canWrite: boolean; onClose: () => void; onChanged: () => void }) {
  const [form, setForm] = useState<Partial<LEntry> | null>(null);
  const i = row.i;
  let run = 0;
  const newBill = (): Partial<LEntry> => {
    const pack = packOf(i);
    const to = i.license_until ? iso(i.license_until).slice(0, 10) : addYear(new Date().toISOString(), 365);
    return { kind: "bill", date: new Date().toISOString().slice(0, 10), pack, mrp: prices[pack], discount_pct: 0, amount: prices[pack], period_to: to, period_from: addYear(to, -365), note: "" };
  };
  return (
    <Drawer open wide title={i.company || "Customer"} sub={`${PACKS[packOf(i)].label} · ${row.balance < 0 ? `${rupees(-row.balance)} advance` : `${rupees(row.balance)} due`}${i.license_until ? ` · paid until ${d(i.license_until)}` : ""}`} onClose={onClose}
      footer={<>{canWrite && <><button className="btn btn-primary" onClick={() => setForm(newBill())}><Plus size={15} />Create invoice</button><button className="btn btn-quiet" onClick={() => setForm({ kind: "receipt", date: new Date().toISOString().slice(0, 10), amount: Math.max(0, row.balance), mode: "Bank transfer", ref: "", note: "" })}>Record receipt</button><button className="btn btn-quiet" onClick={() => setForm({ kind: "credit", date: new Date().toISOString().slice(0, 10), amount: 0, note: "" })}>Credit note</button></>}<button className="btn btn-quiet" onClick={onClose}>Close</button></>}>
      {row.unbilled && <div className="mb-4"><Note tone="warn">The paid period up to {d(i.license_until)} has no invoice yet. Press Create invoice: it starts at the {PACKS[packOf(i)].label} MRP of {rupees(prices[packOf(i)])}.</Note></div>}
      <div className="scroll-thin overflow-x-auto rounded-2xl bg-surface">
        <table className="w-full min-w-[560px] text-[0.88rem]">
          <thead><tr className="border-b border-surface-2 text-left text-[0.76rem] uppercase tracking-wide text-ink-3"><th className="px-3 py-2">Date</th><th>Particulars</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="px-3 text-right">Balance</th></tr></thead>
          <tbody>
            {row.entries.map((e) => {
              run += e.kind === "bill" ? Number(e.amount) : -Number(e.amount);
              return (
                <tr key={e.id} className={`border-b border-surface-2 align-top ${canWrite ? "cursor-pointer hover:bg-surface-2/60" : ""}`} onClick={() => canWrite && setForm(e)}>
                  <td className="whitespace-nowrap px-3 py-2">{d(e.date)}</td>
                  <td className="pr-2"><div className="font-medium">{e.kind === "bill" ? <>Invoice {e.invoice_no ?? ""} · {e.pack ? PACKS[e.pack].label : ""} {e.period_from ? `${d(e.period_from)} – ${d(e.period_to)}` : ""} <button className="ml-1 text-[0.8rem] font-normal text-accent underline" onClick={(ev) => { ev.stopPropagation(); printInvoice(e, i, seller); }}>Print</button></> : e.kind === "receipt" ? `Receipt · ${e.mode}` : "Credit note"}</div><div className="text-[0.78rem] text-ink-3">{[e.kind === "bill" && e.discount_pct ? `MRP ${rupees(e.mrp)} less ${e.discount_pct}%` : "", e.ref, e.note].filter(Boolean).join(" · ")}</div></td>
                  <td className="num whitespace-nowrap text-right">{e.kind === "bill" ? rupees(e.amount) : ""}</td>
                  <td className="num whitespace-nowrap text-right">{e.kind !== "bill" ? rupees(e.amount) : ""}</td>
                  <td className="num whitespace-nowrap px-3 text-right font-medium">{rupees(run)}</td>
                </tr>
              );
            })}
            {!row.entries.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-ink-3">Nothing yet.</td></tr>}
          </tbody>
          <tfoot><tr className="font-semibold"><td className="px-3 py-2" colSpan={2}>Total</td><td className="num text-right">{rupees(row.billed)}</td><td className="num text-right">{rupees(row.received)}</td><td className="num px-3 text-right">{rupees(row.balance)}</td></tr></tfoot>
        </table>
      </div>
      {form && <EntryForm i={i} x={form} prices={prices} onClose={() => setForm(null)} onSaved={() => { setForm(null); onChanged(); }} />}
      {!seller.address && <p className="mt-3 text-[0.8rem] text-ink-3">Add your address and bank details under Invoice details, so they print on invoices.</p>}
    </Drawer>
  );
}

function EntryForm({ i, x, prices, onClose, onSaved }: { i: Install; x: Partial<LEntry>; prices: Prices; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Partial<LEntry>>(x);
  const [err, setErr] = useState("");
  const bill = f.kind === "bill";
  const set = (p: Partial<LEntry>) => { setErr(""); setF((v) => { const n = { ...v, ...p }; if (n.kind === "bill" && ("mrp" in p || "discount_pct" in p || "pack" in p)) n.amount = Math.round(Number(n.mrp || 0) * (1 - Number(n.discount_pct || 0) / 100)); return n; }); };
  const save = async () => {
    try { await post("ledger-save", { id: f.id, install: i.id, kind: f.kind, date: f.date, pack: f.pack, from: f.period_from, to: f.period_to, mrp: f.mrp, discount: f.discount_pct, amount: f.amount, mode: f.mode, ref: f.ref, note: f.note }); onSaved(); }
    catch (e) { setErr((e as Error).message); }
  };
  const del = async () => { try { await post("ledger-delete", { id: f.id }); onSaved(); } catch (e) { setErr((e as Error).message); } };
  return (
    <Drawer open title={`${f.id ? "Edit" : "New"} ${KIND_LABEL[f.kind!].toLowerCase()} · ${i.company}`} sub={bill ? "Starts at the package MRP; give a discount in %. Its number is given when you save." : f.kind === "receipt" ? "Money received from the customer." : "Lowers what the customer owes."} onClose={onClose}
      footer={<><button className="btn btn-primary" onClick={save}>Save</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{err && <span className="text-sm text-neg">{err}</span>}{f.id && <button className="btn btn-quiet btn-sm ml-auto !text-neg" onClick={del}>Delete</button>}</>}>
      <Grid>
        <F label="Date"><TextIn type="date" value={f.date ?? ""} onChange={(v) => set({ date: v })} /></F>
        {bill && <F label="Package"><select className="field" value={f.pack ?? "platinum"} onChange={(e) => { const pk = e.target.value as Pack; set({ pack: pk, mrp: prices[pk] }); }}>{(["silver", "gold", "platinum"] as Pack[]).map((k) => <option key={k} value={k}>{PACKS[k].label}</option>)}</select></F>}
        {bill && <F label="Period from"><TextIn type="date" value={f.period_from ?? ""} onChange={(v) => set({ period_from: v })} /></F>}
        {bill && <F label="Period to"><TextIn type="date" value={f.period_to ?? ""} onChange={(v) => set({ period_to: v })} /></F>}
        {bill && <F label="MRP"><NumIn value={Number(f.mrp ?? 0)} onChange={(v) => set({ mrp: v })} suffix="₹" /></F>}
        {bill && <F label="Discount"><NumIn value={Number(f.discount_pct ?? 0)} onChange={(v) => set({ discount_pct: v })} suffix="%" /></F>}
        <F label={bill ? "Invoice amount" : "Amount"} hint={bill && f.discount_pct ? `${rupees(Number(f.mrp ?? 0))} less ${f.discount_pct}%` : undefined}><NumIn value={Number(f.amount ?? 0)} onChange={(v) => set({ amount: v })} suffix="₹" /></F>
        {f.kind === "receipt" && <F label="Mode"><select className="field" value={f.mode ?? MODES[0]} onChange={(e) => set({ mode: e.target.value })}>{MODES.map((m) => <option key={m}>{m}</option>)}</select></F>}
        {f.kind === "receipt" && <F label="UTR / cheque / ref no."><TextIn value={f.ref ?? ""} onChange={(v) => set({ ref: v })} upper /></F>}
        <F label="Note" span={2}><TextIn value={f.note ?? ""} onChange={(v) => set({ note: v })} placeholder={bill ? "Referral discount, renewal…" : ""} /></F>
      </Grid>
    </Drawer>
  );
}

/** Who the invoices are from. Not registered under GST for now: no GSTIN, no tax on the invoice. */
function SellerCard({ seller, onSaved }: { seller: Seller; onSaved: (s: Seller) => void }) {
  const [s, setS] = useState<Seller>(seller);
  const [msg, setMsg] = useState("");
  const set = (p: Partial<Seller>) => { setMsg(""); setS((v) => ({ ...v, ...p })); };
  const save = async () => { try { await post("seller", s); onSaved(s); setMsg("Saved"); setTimeout(() => setMsg(""), 1500); } catch (e) { setMsg((e as Error).message); } };
  const area = (v: string, on: (t: string) => void, ph: string) => <textarea className="field min-h-[4.5rem]" value={v} onChange={(e) => on(e.target.value)} placeholder={ph} />;
  return (
    <details className="mt-4 rounded-2xl bg-surface p-5" open={!seller.address}>
      <summary className="cursor-pointer font-semibold">Invoice details <span className="font-normal text-ink-3">· printed on every invoice</span></summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <F label="Business name"><TextIn value={s.name} onChange={(v) => set({ name: v })} /></F>
        <F label="PAN" hint="Optional"><TextIn value={s.pan} onChange={(v) => set({ pan: v.toUpperCase() })} upper /></F>
        <F label="Address" span={2}>{area(s.address, (v) => set({ address: v }), "Street, city, state, PIN")}</F>
        <F label="Phone"><TextIn value={s.phone} onChange={(v) => set({ phone: v })} /></F>
        <F label="Email"><TextIn value={s.email} onChange={(v) => set({ email: v })} /></F>
        <F label="Bank / UPI for payment" span={2}>{area(s.bank, (v) => set({ bank: v }), "Bank name, account no., IFSC, UPI ID")}</F>
        <F label="Note at the bottom" span={2} hint="Optional, e.g. payment terms">{area(s.note, (v) => set({ note: v }), "Payment due within 7 days.")}</F>
      </div>
      <div className="mt-3 flex items-center gap-3"><button className="btn btn-primary btn-sm" onClick={save}>Save details</button>{msg && <span className="text-sm text-ink-2">{msg}</span>}</div>
      <p className="mt-2 text-[0.8rem] text-ink-3">Invoices carry no GST and say “Not registered under GST”. When you register, GST can be added.</p>
    </details>
  );
}

/** Prints the invoice for one bill (the print dialog also saves it as PDF). Printed from a hidden frame, so no pop-up is needed. */
function printInvoice(e: LEntry, i: Install, s: Seller) {
  const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const lines = (t: string) => esc(t).replace(/\n/g, "<br>");
  const money = (n: number) => `₹${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const day = (t?: string | null) => (t ? new Date(t).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "");
  const pack = e.pack ? PACKS[e.pack].label : "";
  const disc = Number(e.mrp) - Number(e.amount);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${esc(e.invoice_no ?? "")}</title><style>
  *{box-sizing:border-box}body{font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1c1917;margin:0;padding:32px;background:#fff}
  .page{max-width:780px;margin:0 auto}.top{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #1c1917;padding-bottom:14px}
  h1{margin:0;font-size:22px;letter-spacing:.04em}.muted{color:#57534e}.box{display:flex;justify-content:space-between;gap:24px;margin:18px 0}
  table{width:100%;border-collapse:collapse;margin-top:8px}th,td{padding:8px 6px;border-bottom:1px solid #e7e5e4;text-align:left;vertical-align:top}
  th{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#57534e}.r{text-align:right}.tot td{font-weight:700;border-bottom:2px solid #1c1917}
  .foot{margin-top:22px;display:flex;justify-content:space-between;gap:24px}.small{font-size:11px;color:#57534e}
  @media print{body{padding:0}.noprint{display:none}}</style></head><body><div class="page">
  <div class="top"><div><div style="font-size:18px;font-weight:700">${esc(s.name)}</div><div class="muted">${lines(s.address)}</div>
  <div class="muted">${[s.phone, s.email].filter(Boolean).map(esc).join(" · ")}</div>${s.pan ? `<div class="muted">PAN ${esc(s.pan)}</div>` : ""}<div class="small">Not registered under GST</div></div>
  <div style="text-align:right"><h1>INVOICE</h1><div><b>${esc(e.invoice_no ?? "")}</b></div><div class="muted">Date ${day(e.date)}</div></div></div>
  <div class="box"><div><div class="small">BILL TO</div><div style="font-weight:600">${esc(i.company)}</div><div class="muted">${[i.city, i.phone, i.email].filter(Boolean).map(esc).join(" · ")}</div></div>
  <div style="text-align:right"><div class="small">SUBSCRIPTION PERIOD</div><div>${day(e.period_from)} to ${day(e.period_to)}</div></div></div>
  <table><thead><tr><th>#</th><th>Description</th><th class="r">MRP</th><th class="r">Discount</th><th class="r">Amount</th></tr></thead><tbody>
  <tr><td>1</td><td>Sankhya OS ${esc(pack)} package, one-year subscription<div class="small">${day(e.period_from)} to ${day(e.period_to)}${e.note ? ` · ${esc(e.note)}` : ""}</div></td>
  <td class="r">${money(e.mrp)}</td><td class="r">${disc > 0 ? `${money(disc)}<div class="small">${Number(e.discount_pct)}%</div>` : "—"}</td><td class="r">${money(e.amount)}</td></tr>
  <tr class="tot"><td></td><td>Total</td><td></td><td></td><td class="r">${money(e.amount)}</td></tr></tbody></table>
  <div style="margin-top:8px"><b>Amount in words:</b> ${esc(inWords(Number(e.amount)))}</div>
  <div class="foot"><div>${s.bank ? `<div class="small">PAYMENT TO</div><div>${lines(s.bank)}</div>` : ""}${s.note ? `<div style="margin-top:10px">${lines(s.note)}</div>` : ""}</div>
  <div style="text-align:right;align-self:flex-end"><div style="margin-top:40px">For ${esc(s.name)}</div><div class="small">Authorised signatory</div></div></div>
  <p class="small" style="margin-top:28px">This is a computer-generated invoice.</p></div></body></html>`;
  const f = document.createElement("iframe");
  f.setAttribute("aria-hidden", "true");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  f.dataset.invoice = e.invoice_no ?? "";
  document.body.appendChild(f);
  const doc = f.contentDocument!;
  doc.open(); doc.write(html); doc.close();
  setTimeout(() => { f.contentWindow?.focus(); f.contentWindow?.print(); setTimeout(() => f.remove(), 60000); }, 300);
}
