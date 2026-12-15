"use client";
// Pen drive edition: link the drive to the web account and keep both copies of the records the same.
import { useCallback, useEffect, useRef, useState } from "react";
import { Cloud, CloudOff, RefreshCw } from "lucide-react";
import { stateOf, usable, type LicenseState } from "@/lib/license";
import { PEN_DRIVE } from "@/lib/contact";
import * as S from "@/lib/stone/drivesync";
import type { StoneDB } from "@/lib/stone/types";
import { F, Grid, Note, Section, TextIn } from "./ui";
import type { Ctx } from "./StoneApp";

const MIN = 60_000;

/** Runs the sync while the drive is open and linked: on opening, every 3 minutes, 20 s after a change, and when the internet comes back. */
export function useDriveSync(on: boolean, db: StoneDB | null, replace: (db: StoneDB) => void) {
  const ref = useRef(db);
  ref.current = db;
  const [, bump] = useState(0);
  useEffect(() => S.subscribe(() => bump((n) => n + 1)), []);
  const st = typeof window === "undefined" ? null : S.load();
  const live = on && !!st?.ready;
  const run = useCallback(() => { void S.syncNow(() => ref.current, replace); }, [replace]);
  useEffect(() => {
    if (!live) return;
    run();
    const t = window.setInterval(run, 3 * MIN);
    window.addEventListener("online", run);
    return () => { window.clearInterval(t); window.removeEventListener("online", run); };
  }, [live, run]);
  useEffect(() => {
    if (!live || !db) return;
    S.noteChanges(db);
    const t = window.setTimeout(run, 20_000);
    return () => window.clearTimeout(t);
  }, [live, db, run]);
  return { state: st, run };
}

/** A linked drive works on the web account's plan (no pen drive package limits) while the web says it is in use. */
export function webPlan(st: S.SyncState | null): LicenseState | null {
  if (!st?.ready || !st.lic || !S.comboActive(st)) return null;
  if (Date.now() - st.lic.at > 30 * 24 * 60 * MIN) return null; // not heard from the web for a month
  const s = stateOf(st.lic.info, st.lic.now + (Date.now() - st.lic.at));
  return usable(s) ? s : null;
}

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / MIN);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

/** Settings → Web account sync (pen drive only). */
export function DriveSyncSection({ ctx, sync }: { ctx: Ctx; sync: { state: S.SyncState | null; run: () => void } }) {
  const st = sync.state;
  const [email, setEmail] = useState(st?.email ?? "");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code" | "choose">("email");
  const [org, setOrg] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sure, setSure] = useState(false);
  const getDb = () => ctx.root;

  const send = async () => {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return setErr("Enter the email of your web account.");
    setBusy(true); setErr("");
    const r = await S.askCode(e).catch(() => "Could not reach sankhyaos.co.in. Check the internet.");
    setBusy(false);
    if (r) return setErr(r);
    setStep("code");
  };
  const check = async () => {
    setBusy(true); setErr("");
    const r = await S.link(email.trim().toLowerCase(), code, getDb(), ctx.replace).catch(() => ({ error: "Could not reach sankhyaos.co.in. Check the internet." }));
    setBusy(false);
    if ("error" in r) return setErr(r.error);
    if ("choose" in r) { setOrg(r.orgName); setStep("choose"); return; }
    ctx.say("Pen drive linked. Records are now kept the same on the web account.", "good");
  };
  const keep = async (which: "web" | "drive") => {
    setBusy(true); setErr("");
    const e = await S.firstSync(which, getDb(), ctx.replace);
    setBusy(false);
    if (e) return setErr(e);
    ctx.say(which === "web" ? "Records taken from the web account. The pen drive's old copy is kept as a restore point there." : "Pen drive records sent to the web account. Its old copy is kept as a restore point there.", "good");
  };
  const unlink = async () => { setBusy(true); await S.unlink(); setBusy(false); setSure(false); setStep("email"); setCode(""); ctx.say("Pen drive unlinked. Its records stay on the drive.", "plain"); };

  const linked = !!st?.ready;
  const combo = linked && S.comboActive(st);
  const until = st?.lic?.info.combo;
  return (
    <Section title="Combo version: pen drive + web">
      <div className="-mt-1 mb-3 flex flex-wrap items-center gap-x-2 text-[0.86rem]">
        <span className="text-ink-3">This pen drive:</span>
        <span className="font-medium">{combo ? `Combo version${until ? ` (until ${new Date(`${until}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })})` : ""}` : "Pen drive only"}</span>
      </div>
      {!combo && <div className="mb-3"><Note>{"Keeping this pen drive and a Sankhya OS web account in sync is part of the Combo version. To switch it on, message "}<a className="underline" href={`https://wa.me/${PEN_DRIVE.whatsapp}?text=${encodeURIComponent("I want the Sankhya OS Combo version (pen drive + web).")}`} target="_blank" rel="noreferrer">{PEN_DRIVE.phoneLabel}</a>{" on WhatsApp. Once it is on, link the drive below with the web account's owner email."}</Note></div>}
      {!linked && step === "email" && (
        <>
          <p className="-mt-1 mb-3 text-[0.86rem] text-ink-2">Link this pen drive to your Sankhya OS web account. The pen drive keeps working without internet; whenever it is online, entries made here go to the web and entries made on the web come here, so both stay the same. A linked Combo drive gets the web plan&apos;s full features.</p>
          <Grid>
            <F label="Web account email (owner)"><TextIn value={email} onChange={setEmail} placeholder="you@company.com" /></F>
          </Grid>
          <div className="mt-3 flex flex-wrap gap-2"><button className="btn btn-primary btn-sm" disabled={busy} onClick={send}><Cloud size={15} />{busy ? "Sending…" : "Send code"}</button></div>
        </>
      )}
      {!linked && step === "code" && (
        <>
          <p className="-mt-1 mb-3 text-[0.86rem] text-ink-2">{`A 6-digit code has been emailed to ${email}. Type it here.`}</p>
          <Grid><F label="Code from the email"><TextIn value={code} onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} placeholder="123456" /></F></Grid>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn btn-primary btn-sm" disabled={busy || code.length !== 6} onClick={check}>{busy ? "Linking…" : "Link pen drive"}</button>
            <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => { setStep("email"); setErr(""); }}>Change email</button>
          </div>
        </>
      )}
      {!linked && step === "choose" && (
        <>
          <Note tone="warn">{`Both this pen drive and the web account${org ? ` (${org})` : ""} already have records. Choose which copy to keep: it replaces the other everywhere. The copy that is replaced is kept as a restore point on the web account (Settings → Restore points), so it can be brought back.`}</Note>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => keep("drive")}>{busy ? "Working…" : "Keep the pen drive's records"}</button>
            <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => keep("web")}>Keep the web account's records</button>
          </div>
        </>
      )}
      {linked && st && (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {st.error ? <CloudOff size={16} className="text-warn" /> : <Cloud size={16} className="text-accent" />}
            <span className="font-medium">{`Linked to ${st.orgName || "your web account"}`}</span>
            <span className="text-[0.86rem] text-ink-3">{st.email}</span>
          </div>
          <p className="mt-1 text-[0.86rem] text-ink-3">{S.isBusy() ? "Syncing…" : st.lastSync ? `Last synced ${ago(st.lastSync)}.` : "Not synced yet."} Syncs on opening, every 3 minutes and shortly after each change, whenever the internet is on.</p>
          {st.error && <div className="mt-2"><Note tone="warn">{st.error}</Note></div>}
          <div className="mt-3 flex flex-wrap gap-2">
            {st.relink
              ? <button className="btn btn-primary btn-sm" disabled={busy} onClick={async () => { await S.unlink(); setStep("email"); }}>Link again</button>
              : <button className="btn btn-quiet btn-sm" disabled={S.isBusy()} onClick={sync.run}><RefreshCw size={14} />Sync now</button>}
            {!sure ? <button className="btn btn-quiet btn-sm" onClick={() => setSure(true)}>Unlink</button>
              : <button className="btn btn-quiet btn-sm text-neg" disabled={busy} onClick={unlink}>Press again to unlink</button>}
          </div>
        </>
      )}
      {err && <div className="mt-3"><Note tone="warn">{err}</Note></div>}
    </Section>
  );
}
