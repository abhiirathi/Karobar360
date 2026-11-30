"use client";
import { useEffect, useState } from "react";
import { HardDrive } from "lucide-react";
import Logo from "@/components/Logo";
import { accountSettings, type Biz } from "@/lib/stone/account";
import { offlineLicense, isDesktop } from "@/lib/license-offline";
import { offlineAuth } from "@/lib/offline-auth";
import { savedRef } from "@/lib/license";
import type { StoneSettings } from "@/lib/stone/types";

const LINES: { kind: Biz["kind"]; label: string; hint: string }[] = [
  { kind: "mine", label: "Mine / quarry", hint: "Blocks, rawanna, cost per tonne" },
  { kind: "processing", label: "Manufacturing unit", hint: "Gang saws, slabs and lots" },
  { kind: "distribution", label: "Distribution / depot", hint: "Slab stock, sales, dealers" },
];

/**
 * First run of the pen drive edition: the company's details. They register this drive (and start the 14-day trial)
 * when the laptop is online; the business data itself stays on the drive.
 */
export default function OfflineSetup({ onDone }: { onDone: (s: StoneSettings) => void }) {
  const [f, setF] = useState({ company: "", name: "", email: "", phone: "", city: "", ref: "", pass: "", pass2: "" });
  const [lines, setLines] = useState<Biz["kind"][]>(["distribution"]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { setF((x) => ({ ...x, ref: savedRef() })); }, []);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const go = async () => {
    if (!f.company.trim()) return setErr("Enter your company name.");
    // Email and mobile are optional; when typed they must be complete.
    if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setErr("Check the email, or leave it blank.");
    if (f.phone.trim() && f.phone.replace(/\D/g, "").length < 10) return setErr("Enter a 10-digit mobile number, or leave it blank.");
    if (!lines.length) return setErr("Tick at least one business.");
    if (f.pass.trim().length < 6) return setErr("Choose a password of at least 6 characters.");
    if (f.pass !== f.pass2) return setErr("The two passwords are not the same.");
    setBusy(true); setErr("");
    // The owner's password, and this drive's admin password (sent to Karobar360 with the registration).
    await offlineAuth.setOwner(f.pass);
    await offlineAuth.ensureAdmin();
    const r = await offlineLicense.register({ company: f.company.trim(), email: f.email.trim().toLowerCase(), phone: f.phone.trim(), ref: f.ref.trim().toUpperCase() });
    setBusy(false);
    if (r.error) return setErr(r.error);
    offlineAuth.markSignedIn();
    onDone(accountSettings(f.company.trim(), { city: f.city, phone: f.phone, businesses: lines.map((kind) => ({ kind, name: f.company.trim(), gstin: "" })) }));
  };
  const label = "mb-1.5 block text-[0.86rem] font-medium text-ink";
  return (
    <div className="grid min-h-screen place-items-center px-5 py-10">
      <div className="w-full max-w-xl">
        <Logo />
        <div className="mt-6 rounded-[28px] bg-surface p-7 sm:p-9">
          <div className="flex items-center gap-2 text-[0.84rem] font-medium text-accent"><HardDrive size={16} />{isDesktop() ? "Pen drive edition" : "Offline edition"}</div>
          <h1 className="mt-2 text-[1.8rem] font-semibold leading-tight tracking-tight">Set up Karobar360</h1>
          <p className="mt-2 text-ink-2">Your business data stays on this pen drive. The first 14 days are free; after that an activation code opens it for a year.</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2"><span className={label}>Company name *</span><input className="field" value={f.company} onChange={(e) => set("company", e.target.value)} autoComplete="organization" /></label>
            <label className="block"><span className={label}>Your name</span><input className="field" value={f.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" /></label>
            <label className="block"><span className={label}>City</span><input className="field" value={f.city} onChange={(e) => set("city", e.target.value)} placeholder="Kishangarh" /></label>
            <label className="block"><span className={label}>Email <span className="font-normal text-ink-3">(optional)</span></span><input className="field" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" /></label>
            <label className="block"><span className={label}>Mobile <span className="font-normal text-ink-3">(optional)</span></span><input className="field num" type="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" placeholder="98290 12345" /></label>
            <label className="block"><span className={label}>Password *</span><input className="field" type="password" value={f.pass} onChange={(e) => set("pass", e.target.value)} autoComplete="new-password" placeholder="At least 6 characters" /></label>
            <label className="block"><span className={label}>Password again *</span><input className="field" type="password" value={f.pass2} onChange={(e) => set("pass2", e.target.value)} autoComplete="new-password" /></label>
            <p className="text-[0.8rem] text-ink-3 sm:col-span-2">Asked every time Karobar360 opens. If you forget it, Karobar360 can let you in with this drive's admin password and you set a new one.</p>
          </div>
          <div className="mt-5"><span className={label}>Your businesses *</span>
            <div className="grid gap-2 sm:grid-cols-3">
              {LINES.map((l) => { const on = lines.includes(l.kind); return (
                <button key={l.kind} type="button" aria-pressed={on} onClick={() => setLines((x) => (on ? x.filter((y) => y !== l.kind) : [...x, l.kind]))} className={`rounded-xl border p-3 text-left transition-colors ${on ? "border-accent bg-accent-soft" : "border-surface-2 hover:bg-surface-2"}`}>
                  <span className="block text-[0.9rem] font-medium">{l.label}</span><span className="block text-[0.76rem] text-ink-3">{l.hint}</span>
                </button>
              ); })}
            </div>
          </div>
          <label className="mt-5 block"><span className={label}>Referral code <span className="font-normal text-ink-3">(if someone told you about Karobar360)</span></span><input className="field num uppercase" value={f.ref} onChange={(e) => set("ref", e.target.value)} placeholder="K360-XXXXXX" /></label>
          <button className="btn btn-primary mt-6 w-full !py-3.5" disabled={busy} onClick={go}>{busy ? "Setting up…" : "Start my 14-day free trial"}</button>
          {err && <p className="mt-3 text-sm text-neg" role="alert">{err}</p>}
          <p className="mt-3 text-center text-[0.8rem] text-ink-3">Connect to the internet once (a phone hotspot works) so the trial and your details are registered.</p>
        </div>
      </div>
    </div>
  );
}
