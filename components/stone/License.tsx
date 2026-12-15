"use client";
import { useCallback, useEffect, useState } from "react";
import { Copy, Gift, KeyRound, Lock, MessageCircle, Phone, Share2 } from "lucide-react";
import { prettyCode, savedRef, stateOf, usable, type LicenseInfo, type LicenseState } from "@/lib/license";
import { PEN_DRIVE, PEN_DRIVE_PHONES, SALES, penDrivePhones, waLink } from "@/lib/contact";
import { SITE_URL } from "@/lib/site";
import type { LicSeed, StoneMode } from "@/lib/stone/store";
import { offlineLicense } from "@/lib/license-offline";
import { Drawer, F, Grid, Note } from "./ui";

export type Rules = { refereePct: number; referrerPct: number; cashback: number; cashbackAfter: number };
export type Lic = {
  state: LicenseState | null; // null only while the first answer is on its way; the workspace is never shown without one
  owner: boolean;
  rules: Rules | null;
  referrals: number;
  referredBy: string | null;
  activate: (code: string) => Promise<string | null>; // error text, or null when it worked
  reload: () => void;
};

const dmy = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const daysText = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** A licence and the server's clock when it was read. Days left count on the server's clock, not the computer's. */
type Src = { info: LicenseInfo; now: number; at: number };
/** Least time between two check-ins of a window in use. */
const CHECK_IN = 3 * 60e3;
const serverNow = (s: Src) => s.now + Math.max(0, Date.now() - s.at);

/**
 * The licence of what is open: the company account (web and installed app) or this pen drive (offline edition).
 * In a company account it starts from the licence the server sent with the data (`seed`) and is refreshed from
 * /api/license; the server also refuses data once locked, so a failed or altered licence call never opens the app.
 * The sample company is never locked.
 */
export function useLicense(mode: StoneMode, owner: boolean, ready: boolean, seed: LicSeed | null = null): Lic {
  const [src, setSrc] = useState<Src | null>(null);
  const [extra, setExtra] = useState<{ rules: Rules | null; referrals: number; referredBy: string | null; owner: boolean }>({ rules: null, referrals: 0, referredBy: null, owner });
  const [n, setN] = useState(0);
  const reload = useCallback(() => setN((x) => x + 1), []);
  // Newer word from the server wins, whichever call brought it.
  const take = useCallback((x: Src) => setSrc((cur) => (!cur || x.now >= cur.now ? x : cur)), []);
  useEffect(() => { if (seed && mode === "cloud") take(seed); }, [seed, mode, take]);
  useEffect(() => {
    if (!ready || mode === "demo") return;
    let live = true;
    (async () => {
      if (mode === "offline") { const r = await offlineLicense.load(); if (live) { setSrc({ info: r.info, now: r.now, at: Date.now() }); setExtra((x) => ({ ...x, owner: true, rules: r.rules ?? null })); } return; }
      const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      const r = await fetch("/api/license", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ app: standalone, ref: savedRef() }) }).catch(() => null);
      const j = r?.ok ? await r.json().catch(() => null) : null;
      if (!live || !j?.info) return; // keep the licence that came with the data
      take({ info: j.info, now: Number(j.now) || Date.now(), at: Date.now() });
      setExtra({ rules: j.rules ?? null, referrals: j.referrals ?? 0, referredBy: j.referredBy ?? null, owner: !!j.owner });
    })();
    return () => { live = false; };
  }, [mode, ready, n, take]);
  // Re-check every hour so a trial ends on time in a long-open tab.
  useEffect(() => { const t = setInterval(reload, 3600e3); return () => clearInterval(t); }, [reload]);
  // While someone is working, check in every few minutes (at most once per CHECK_IN), so /admin, sorted by
  // "Last online", keeps whoever is using Sankhya OS now at the top. An idle or hidden window sends nothing.
  useEffect(() => {
    if (!ready || mode === "demo") return;
    let sent = Date.now();
    const used = () => {
      if (document.visibilityState !== "visible" || Date.now() - sent < CHECK_IN) return;
      sent = Date.now();
      reload();
    };
    const evs = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
    evs.forEach((e) => window.addEventListener(e, used, { passive: true }));
    return () => evs.forEach((e) => window.removeEventListener(e, used));
  }, [mode, ready, reload]);
  // Pen drive: check in as soon as the internet comes back, so days used offline reach /admin without waiting an hour.
  useEffect(() => {
    if (mode !== "offline") return;
    window.addEventListener("online", reload);
    return () => window.removeEventListener("online", reload);
  }, [mode, reload]);

  const activate = async (code: string) => {
    if (mode === "offline") {
      // A long text with a dot is a licence file from Sankhya OS for a drive that cannot go online.
      const r = code.trim().length > 60 && code.includes(".") ? offlineLicense.useFile(code) : await offlineLicense.activate(code);
      if (r.info) setSrc({ info: r.info, now: Date.now(), at: Date.now() });
      return r.error ?? null;
    }
    const r = await fetch("/api/license/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok && j.info) { setSrc({ info: j.info, now: Number(j.now) || Date.now(), at: Date.now() }); return null; }
    return (j as { error?: string }).error ?? "Could not reach Sankhya OS. Check the internet and try again.";
  };
  return { state: src ? stateOf(src.info, serverNow(src)) : null, ...extra, activate, reload };
}

/** Thin strip at the top during the trial, and in the last 15 days of a subscription. */
export function LicenseBanner({ lic, onOpen, onContact }: { lic: Lic; onOpen: () => void; onContact?: () => void }) {
  const s = lic.state;
  if (!s || !usable(s)) return null;
  if (s.phase === "paid" && s.daysLeft > 15) return null;
  const soon = s.daysLeft <= 3;
  return (
    <div className={`no-print mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-4 py-3 text-[0.9rem] ${soon ? "bg-warn-soft" : "bg-surface"}`}>
      <span><b>{s.phase === "trial" ? "Free trial" : "Subscription"}:</b> {daysText(s.daysLeft)} left · ends {dmy(s.ends)}</span>
      <button className="font-medium text-accent underline-offset-4 hover:underline" onClick={onOpen}>{lic.owner ? (s.phase === "trial" ? "Activate the full version" : "Renew") : "See plan"}</button>
      {onContact && <button className="font-medium text-accent underline-offset-4 hover:underline" onClick={onContact}>Contact us</button>}
      {lic.rules && s.info.refCode && <button className="ml-auto inline-flex items-center gap-1.5 text-ink-2 underline-offset-4 hover:underline" onClick={onOpen}><Gift size={14} />Refer and earn</button>}
    </div>
  );
}

function ActivateBox({ lic, onDone }: { lic: Lic; onDone?: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    if (!code.trim()) return setErr("Enter the activation code.");
    setBusy(true); setErr("");
    const e = await lic.activate(code);
    setBusy(false);
    if (e) setErr(e); else onDone?.();
  };
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <div className="min-w-[220px] flex-1"><input className="field num uppercase tracking-wider" value={code} onChange={(e) => setCode(e.target.value)} onBlur={() => setCode((c) => (c.length <= 30 ? prettyCode(c) || c : c.trim()))} placeholder="SOS-XXXX-XXXX-XXXX-XXXX" aria-label="Activation code or licence file" autoComplete="off" /></div>
        <button className="btn btn-primary" disabled={busy} onClick={go}><KeyRound size={15} />{busy ? "Checking…" : "Activate"}</button>
      </div>
      {err && <p className="mt-2 text-sm text-neg" role="alert">{err}</p>}
    </div>
  );
}

/** WhatsApp and call buttons. The pen drive edition goes to its provider's number. */
function Contact({ company, why, pen }: { company: string; why: string; pen?: boolean }) {
  const to = pen ? PEN_DRIVE : SALES;
  // The pen drive edition shows both numbers to call: the provider's and Sankhya OS sales.
  const calls = pen ? PEN_DRIVE_PHONES : [SALES];
  return (
    <div className="flex flex-wrap gap-2">
      <a className="btn btn-quiet" href={waLink(`Hi, ${why} for Sankhya OS${company ? ` (${company})` : ""}.`, to.whatsapp)} target="_blank" rel="noreferrer"><MessageCircle size={15} />WhatsApp us</a>
      {calls.map((c) => <a key={c.whatsapp} className="btn btn-quiet" href={`tel:+${c.whatsapp}`}><Phone size={15} /><span className="num">{c.phoneLabel}</span></a>)}
    </div>
  );
}

/** Shown instead of the workspace when the trial or subscription has ended. Data stays; a backup can still be taken. */
export function LockScreen({ lic, company, onBackup }: { lic: Lic; company: string; onBackup?: () => void }) {
  const s = lic.state!;
  // Charts leave a hidden measuring element (with the last figure they measured, e.g. "1.5k") in the page.
  useEffect(() => { document.getElementById("recharts_measurement_span")?.remove(); }, []);
  const revoked = s.phase === "revoked";
  const pen = s.info.kind === "pendrive";
  return (
    <div className="grid min-h-screen place-items-center px-5 py-10">
      <div className="w-full max-w-lg rounded-[28px] bg-surface p-7 sm:p-9">
        <div className="grid h-11 w-11 place-items-center rounded-full bg-warn-soft text-warn"><Lock size={20} /></div>
        <h1 className="mt-5 text-[1.7rem] font-semibold leading-tight tracking-tight">{revoked ? "This licence has been stopped" : s.info.until ? "Your subscription has ended" : "Your 14-day free trial has ended"}</h1>
        <p className="mt-2 text-ink-2">{revoked ? "Contact Sankhya OS to restore access." : `${company || "Your company"}'s data is safe and nothing has been deleted. ${lic.owner ? "Enter an activation code to open Sankhya OS again for a year." : "Ask the owner of the account to activate the full version."}`}</p>
        {!revoked && lic.owner && <div className="mt-6"><F label="Activation code" box><ActivateBox lic={lic} /></F></div>}
        <div className="mt-6 border-t border-surface-2 pt-5">
          {pen && <div className="mb-2 font-semibold">To continue using Sankhya OS, contact the provider at <span className="num">{penDrivePhones()}</span></div>}
          <div className="mb-2 text-[0.86rem] text-ink-3">No code yet? We will send one as soon as the payment is done.</div>
          <Contact company={company} pen={pen} why={revoked ? "I need help with my licence" : "I want to activate the full version"} />
        </div>
        {onBackup && lic.owner && <button className="mt-5 text-[0.86rem] text-ink-2 underline underline-offset-4" onClick={onBackup}>Download a backup of your data</button>}
      </div>
    </div>
  );
}

/** Plan, activation and the referral programme. */
export function PlanDrawer({ lic, company, onClose }: { lic: Lic; company: string; onClose: () => void }) {
  const s = lic.state;
  const code = s?.info.refCode ?? "";
  const r = lic.rules;
  const link = `${SITE_URL}/pricing?ref=${code}`;
  const msg = `I use Sankhya OS for my stone business: stock, sales and ledgers in one place. Use my code ${code} and get ${r?.refereePct ?? 10}% off the full version (the code works once): ${link}`;
  const [copied, setCopied] = useState(false);
  return (
    <Drawer open title="Plan and referrals" sub={company} onClose={onClose} footer={<button className="btn btn-quiet" onClick={onClose}>Close</button>}>
      {s && (
        <div className="rounded-2xl bg-surface p-4">
          <div className="text-[0.84rem] text-ink-3">{s.phase === "trial" ? "Free trial" : s.phase === "paid" ? "Full version" : "Ended"}</div>
          <div className="mt-1 text-[1.3rem] font-semibold">{s.phase === "trial" || s.phase === "paid" ? `${daysText(s.daysLeft)} left` : "Locked"}</div>
          <div className="text-[0.86rem] text-ink-2">{s.phase === "paid" ? "Paid until" : "Ends"} {dmy(s.ends)}</div>
          {lic.referredBy && <div className="mt-2 text-[0.84rem] text-ink-3">Joined with a referral from {lic.referredBy}{r ? `: ${r.refereePct}% off your full version` : ""}.</div>}
        </div>
      )}
      {lic.owner && (
        <div className="mt-6">
          <div className="mb-2 font-semibold">{s?.phase === "paid" ? "Add another year" : "Activate the full version"}</div>
          <ActivateBox lic={lic} onDone={onClose} />
          <p className="mt-2 text-[0.82rem] text-ink-3">Each code works once and opens Sankhya OS for a year. Entered during the free trial, the year starts when the trial ends, so no trial days are lost; entered later, from the day it is entered, or from the end of your current year if that is later.</p>
          <div className="mt-3"><Contact company={company} pen={s?.info.kind === "pendrive"} why="I want an activation code" /></div>
        </div>
      )}
      {code && r && (
        <div className="mt-8 rounded-2xl bg-accent-soft p-5">
          <div className="flex items-center gap-2 font-semibold"><Gift size={17} />Refer and earn</div>
          <ul className="mb-4 mt-2 list-disc space-y-1 pl-5 text-[0.9rem] text-ink-2 marker:text-accent">
            <li>Share your code with another stone business. <b>Each code can be used only once.</b></li>
            <li>They get <b>{r.refereePct}% off</b> the full version.</li>
            <li>When they buy, you get <b>₹{r.cashback.toLocaleString("en-IN")} cashback</b>, once you have used Sankhya OS for {r.cashbackAfter} days.</li>
          </ul>
          <Grid>
            <F label="Your referral code" box><div className="field num flex items-center justify-between text-[1.05rem] font-semibold tracking-wider">{code}<button type="button" aria-label="Copy code" className="text-ink-3 hover:text-ink" onClick={() => { navigator.clipboard?.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); }}><Copy size={15} /></button></div></F>
            <F label="Code status" box><div className={`field flex items-center ${lic.referrals > 0 ? "text-ink-2" : "text-accent"}`}>{lic.referrals > 0 ? "Used" : "Not used yet"}</div></F>
          </Grid>
          {lic.referrals > 0 ? <p className="mt-3 text-[0.88rem] text-ink-2">Your code has been used. The cashback is paid once you have used Sankhya OS for {r.cashbackAfter} days.</p> : <div className="mt-3 flex flex-wrap gap-2">
            <a className="btn btn-primary" href={waLink(msg)} target="_blank" rel="noreferrer"><Share2 size={15} />Share on WhatsApp</a>
            <button className="btn btn-quiet" onClick={() => { navigator.clipboard?.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}><Copy size={15} />{copied ? "Copied" : "Copy link"}</button>
          </div>}
        </div>
      )}
      {!s && <Note>Plan details are not available right now. Check the internet connection.</Note>}
    </Drawer>
  );
}
