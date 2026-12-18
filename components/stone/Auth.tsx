"use client";
import { useEffect, useState } from "react";
import { Check, Factory, Globe, Mountain, Store } from "lucide-react";
import Logo from "@/components/Logo";
import InstallApp from "@/components/InstallApp";
import { LangSwitch } from "./LangSwitch";
import { STATE_LIST } from "@/lib/stone/calc";
import { REF_KEY, TRIAL_DAYS, refCode, savedRef } from "@/lib/license";
import { waLink } from "@/lib/contact";
import StartScreen from "./StartScreen";
import { isDemo } from "@/lib/demo";
import { track, trackOnce } from "@/lib/track";

type AuthInfo = { pending: { email: string; name: string } | null; google: boolean; email: boolean; demo?: boolean; /** Already signed in here, to an account of their own. */ as?: string };

const ERRS: Record<string, string> = {
  google_off: "Google sign-in is not switched on yet. Use your email or mobile number.",
  google: "Google sign-in did not finish. Try again.",
  link: "That sign-in link has expired or was already replaced. Ask for a new one.",
  inactive: "This login has been switched off by your company.",
  server: "The server could not finish signing you in. Try again in a minute.",
};

export default function Auth({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "signup" | "demo">("login");
  const [info, setInfo] = useState<AuthInfo | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("signup")) setMode("signup");
    if (q.get("demo")) setMode("demo"); // the link we send with the demo ID: /stone?demo=1
    const e = q.get("err");
    if (e) setErr(ERRS[e] ?? "");
    if (e || q.get("welcome")) window.history.replaceState(null, "", "/stone");
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()).then((j) => {
      if (j.me) {
        // The demo link opened by someone signed in to their own account: ask, instead of showing that account.
        if (q.get("demo") && j.demo && !isDemo(j.me)) setInfo({ pending: null, google: false, email: false, demo: true, as: j.me.orgName || j.me.login });
        else onDone();
        return;
      }
      setInfo({ pending: j.pending ?? null, google: !!j.google, email: !!j.email, demo: !!j.demo });
    }).catch(() => setInfo({ pending: null, google: false, email: false }));
  }, [onDone]);

  const restart = async () => { await fetch("/api/auth/logout", { method: "POST" }).catch(() => {}); setInfo((i) => (i ? { ...i, pending: null } : i)); setMode("signup"); };

  return (
    <div className="min-h-screen px-4 py-8 sm:py-14">
      <div className="mx-auto max-w-[560px]">
        <div className="flex items-center justify-between">
          <Logo />
          <div className="flex items-center gap-4 text-sm text-ink-2">
            <InstallApp variant="link" />
            <LangSwitch className="-mr-2.5" />
          </div>
        </div>
        {err && <p className="mt-6 rounded-2xl bg-neg-soft px-4 py-3 text-sm text-neg" role="alert">{err}</p>}
        {!info ? (
          <StartScreen />
        ) : info.pending ? (
          <Profile onDone={onDone} verified={info.pending} onRestart={restart} />
        ) : mode === "demo" && info.demo ? (
          <DemoLogin as={info.as} onBack={info.as ? onDone : () => setMode("login")} />
        ) : (
          <Start info={info} kind={mode === "signup" ? "signup" : "login"} onDemo={info.demo ? () => setMode("demo") : undefined} toOther={() => setMode(mode === "login" ? "signup" : "login")} onDone={onDone} />
        )}
      </div>
    </div>
  );
}

/** Google and magic-link entry; the same flow signs in existing people and starts sign-up for new ones. */
function Start({ info, kind, toOther, onDemo, onDone }: { info: AuthInfo; kind: "login" | "signup"; toOther: () => void; onDemo?: () => void; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const enter = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/auth/code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: sent, code }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (r?.ok) {
      // Signed in, or verified and on to company setup: reload the screen either way.
      if (j.next === "/stone") { onDone(); setBusy(false); return; }
      window.location.assign(j.next ?? "/stone");
      return;
    }
    setBusy(false);
    setErr(j?.error ?? "Could not check the code. Check the connection.");
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/auth/magic", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (r?.ok) setSent(email.trim().toLowerCase());
    else setErr(j?.error ?? "Could not send the email. Check the connection.");
  };
  const signup = kind === "signup";
  return (
    <div className="mt-10 rounded-[28px] bg-surface p-7 sm:p-9">
      <Edition />
      <h1 className="mt-2 text-[1.8rem] font-semibold leading-tight tracking-tight">{signup ? "Set up Sankhya OS" : "Sign in"}</h1>
      <p className="mt-2 text-ink-2">{signup ? `Sign up with Google or your email, then create your profile. The first ${TRIAL_DAYS} days are free; after that an activation code opens it for a year.` : "Use Google, or get a sign-in link and code on your email. Your team members use the email their owner added for them."}</p>

      {sent ? (
        <form onSubmit={enter} className="mt-6 rounded-2xl bg-accent-soft px-5 py-4">
          <div className="font-medium">Check your inbox</div>
          <p className="mt-1 text-[0.92rem] text-ink-2">We sent a link and a 6-digit code to <span className="font-medium text-ink">{sent}</span>. Tap the link, or type the code here (easiest in the installed app). Not there? Look in Spam or Promotions.</p>
          <label className="mt-4 block text-sm font-medium" htmlFor="code">6-digit code</label>
          <div className="mt-1.5 flex gap-2">
            <input id="code" className="field num tracking-[0.3em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="000000" />
            <button className="btn btn-primary shrink-0" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Sign in"}</button>
          </div>
          {err && <p className="mt-3 text-sm text-neg" role="alert">{err}</p>}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <button type="button" className="font-medium text-accent underline-offset-4 hover:underline" onClick={() => { setSent(""); setCode(""); setErr(""); }}>Use a different email</button>
            <button type="button" className="text-ink-2 underline-offset-4 hover:underline" disabled={busy} onClick={(e) => { setEmail(sent); send(e as unknown as React.FormEvent); }}>Send again</button>
          </div>
        </form>
      ) : (
        <>
          <a href="/api/auth/google" aria-disabled={!info.google}
            className={`focusable mt-6 flex h-12 w-full items-center justify-center gap-3 rounded-full border border-surface-3 bg-ground font-medium transition-colors hover:bg-surface-2 ${info.google ? "" : "pointer-events-none opacity-50"}`}>
            <GoogleMark />{signup ? "Sign up with Google" : "Continue with Google"}
          </a>
          {!info.google && <p className="mt-2 text-center text-xs text-ink-3">Google sign-in is being switched on.</p>}
          <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wider text-ink-3"><span className="h-px flex-1 bg-surface-2" />or<span className="h-px flex-1 bg-surface-2" /></div>
          <form onSubmit={send}>
            <label className="block text-sm font-medium" htmlFor="em">Work email</label>
            <input id="em" className="field mt-1.5" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required />
            {err && <p className="mt-3 text-sm text-neg" role="alert">{err}</p>}
            <button className="btn btn-primary mt-4 w-full justify-center" disabled={busy || !info.email}>{busy ? "Sending…" : "Email me a sign-in link"}</button>
            {!info.email && <p className="mt-2 text-center text-xs text-ink-3">Email links are being switched on.</p>}
          </form>
        </>
      )}

      <div className="mt-6 border-t border-surface-2 pt-5 text-sm">
        {signup ? (
          <>Already have an account? <button type="button" onClick={toOther} className="font-medium text-accent underline-offset-4 hover:underline">Sign in</button></>
        ) : (
          <>New to Sankhya OS? <button type="button" onClick={toOther} className="font-medium text-accent underline-offset-4 hover:underline">Start your {TRIAL_DAYS}-day free trial</button></>
        )}
        {onDemo && <p className="mt-2">Given a demo ID? <button type="button" onClick={onDemo} className="font-medium text-accent underline-offset-4 hover:underline">Open the demo account</button></p>}
        <p className="mt-2 text-ink-3">Cannot sign in? <a className="font-medium text-accent underline-offset-4 hover:underline" href={waLink("Hi, I cannot sign in to Sankhya OS.")} target="_blank" rel="noreferrer">Contact us on WhatsApp</a>.</p>
      </div>
    </div>
  );
}

/** The shared demo account (lib/demo.ts): an ID and password we give to people who want to try Sankhya OS. */
function DemoLogin({ as, onBack }: { as?: string; onBack: () => void }) {
  const [id, setId] = useState("demo");
  const [pass, setPass] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const enter = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/auth/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, pass }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (r?.ok) { window.location.assign("/stone"); return; } // a fresh page, so nothing of another account stays open
    setErr(j?.error ?? "Could not sign in. Check the connection.");
  };
  return (
    <div className="mt-10 rounded-[28px] bg-surface p-7 sm:p-9">
      <Edition />
      <h1 className="mt-2 text-[1.8rem] font-semibold leading-tight tracking-tight">Open the demo account</h1>
      <p className="mt-2 text-ink-2">A sample stone business you can use freely. Entries stay saved, and everyone with the demo ID sees them.</p>
      {as && <p className="mt-4 rounded-2xl bg-warn-soft px-4 py-3 text-sm"><span>You are signed in to</span> <b className="font-semibold">{as}</b>. <span>Opening the demo signs you out of it in this browser.</span></p>}
      <form onSubmit={enter} className="mt-6">
        <label className="block text-sm font-medium" htmlFor="demo-id">Demo ID</label>
        <input id="demo-id" className="field mt-1.5" autoComplete="username" autoCapitalize="none" spellCheck={false} value={id} onChange={(e) => setId(e.target.value)} required />
        <div className="mt-4 flex items-baseline justify-between text-sm">
          <label className="font-medium" htmlFor="demo-pass">Password</label>
          <button type="button" className="text-ink-2 underline-offset-4 hover:underline" onClick={() => setShow(!show)}>{show ? "Hide password" : "Show password"}</button>
        </div>
        <input id="demo-pass" className="field mt-1.5" type={show ? "text" : "password"} autoComplete="current-password" autoCapitalize="none" spellCheck={false} value={pass} onChange={(e) => setPass(e.target.value)} required />
        {err && <p className="mt-3 text-sm text-neg" role="alert">{err}</p>}
        <button className="btn btn-primary mt-5 w-full justify-center" disabled={busy || !id.trim() || !pass.trim()}>{busy ? "Opening…" : "Open the demo"}</button>
      </form>
      <div className="mt-6 border-t border-surface-2 pt-5 text-sm">
        {as ? <button type="button" onClick={onBack} className="font-medium text-accent underline-offset-4 hover:underline">Stay in my own account</button>
          : <>Have your own account? <button type="button" onClick={onBack} className="font-medium text-accent underline-offset-4 hover:underline">Sign in</button></>}
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

type Biz = "mine" | "processing" | "distribution";
const BIZ: { key: Biz; label: string; short: string; icon: typeof Mountain; suffix: string }[] = [
  { key: "mine", label: "Mine / quarry", short: "Blocks, rawanna, cost per tonne", icon: Mountain, suffix: "Mines" },
  { key: "processing", label: "Manufacturing unit", short: "Gang saws, slabs and lots", icon: Factory, suffix: "Manufacturing" },
  { key: "distribution", label: "Distribution / depot", short: "Slab stock, sales, dealers", icon: Store, suffix: "Distribution" },
];

/** The small label at the top of each card, like the pen drive's "Pen drive edition". */
function Edition() {
  return <div className="flex items-center gap-2 text-[0.84rem] font-medium text-accent"><Globe size={16} />Web edition</div>;
}

/**
 * After the first sign-in: the owner's profile and company on one page, the same as the pen drive's first run
 * (OfflineSetup). One parent account; each business ticked becomes its own firm. Starts the 14-day trial.
 */
function Profile({ onDone, verified, onRestart }: { onDone: () => void; verified: { email: string; name: string }; onRestart: () => void }) {
  const [f, setF] = useState({ name: verified.name, phone: "", company: "", city: "Kishangarh", state: "08", ref: "" });
  const [picked, setPicked] = useState<Biz[]>(["distribution"]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setF((x) => ({ ...x, ref: savedRef() })); trackOnce("lead", "Lead", { content_name: "Sign-up" }); }, []);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const toggle = (k: Biz) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const company = f.company.trim();
    if (!f.name.trim()) return setErr("Enter your name.");
    if (f.phone.trim() && f.phone.replace(/\D/g, "").length < 10) return setErr("Enter a 10-digit mobile number, or leave it blank.");
    if (!company) return setErr("Enter your company name.");
    if (!picked.length) return setErr("Tick at least one business.");
    const ref = f.ref.trim() ? refCode(f.ref) : "";
    if (ref && !/^SOS-[A-Z0-9]{6}$/.test(ref)) return setErr("Check the referral code (SOS-XXXXXX), or leave it blank.");
    // The referral reaches Sankhya OS with the account's first licence check, the same way as a ?ref= link.
    try { if (ref) localStorage.setItem(REF_KEY, ref); else localStorage.removeItem(REF_KEY); } catch {}
    // One business: it carries the company name. Several: "Vaid Group Mines", "Vaid Group Distribution"… (renamed in Settings).
    const businesses = BIZ.filter((b) => picked.includes(b.key)).map((b) => ({ kind: b.key, name: picked.length === 1 ? company : `${company} ${b.suffix}`, gstin: "" }));
    setBusy(true);
    setErr("");
    const r = await fetch("/api/auth/onboard", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ company, name: f.name.trim(), setup: { city: f.city.trim(), state: f.state, phone: f.phone.trim(), businesses } }),
    }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (r?.ok) { track("StartTrial", { currency: "INR", value: 0, content_name: "Web edition" }); onDone(); }
    else setErr(j?.error ?? "Could not create the account. Check the connection.");
  };

  const label = "mb-1.5 block text-[0.86rem] font-medium text-ink";
  return (
    <form onSubmit={submit} className="mt-10 rounded-[28px] bg-surface p-7 sm:p-9">
      <Edition />
      <h1 className="mt-2 text-[1.8rem] font-semibold leading-tight tracking-tight">Create your profile</h1>
      <p className="mt-2 text-ink-2">Your details and your company. The first {TRIAL_DAYS} days are free; after that an activation code opens Sankhya OS for a year.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-accent-soft px-4 py-3 text-sm">
          <span className="inline-flex min-w-0 items-center gap-2"><Check size={15} className="shrink-0 text-accent" /><span className="truncate">Signed in as <span className="font-medium">{verified.email}</span></span></span>
          <button type="button" onClick={onRestart} className="text-ink-2 underline-offset-4 hover:underline">Not you?</button>
        </div>
        <label className="block"><span className={label}>Your name *</span><input className="field" value={f.name} onChange={set("name")} autoComplete="name" /></label>
        <label className="block"><span className={label}>Mobile <span className="font-normal text-ink-3">(optional)</span></span><input className="field num" type="tel" inputMode="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" placeholder="98290 12345" /></label>
        <label className="block sm:col-span-2"><span className={label}>Company name *</span><input className="field" value={f.company} onChange={set("company")} autoComplete="organization" placeholder="Vaid Group" /></label>
        <label className="block"><span className={label}>City</span><input className="field" value={f.city} onChange={set("city")} placeholder="Kishangarh" /></label>
        <label className="block"><span className={label}>State</span><select className="field" value={f.state} onChange={set("state")}>{STATE_LIST.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>

      <div className="mt-5"><span className={label}>Your businesses *</span>
        <div className="grid gap-2 sm:grid-cols-3">
          {BIZ.map((b) => { const on = picked.includes(b.key); const Icon = b.icon; return (
            <button key={b.key} type="button" aria-pressed={on} onClick={() => toggle(b.key)} className={`rounded-xl border p-3 text-left transition-colors ${on ? "border-accent bg-accent-soft" : "border-surface-2 hover:bg-surface-2"}`}>
              <span className="flex items-center gap-1.5 text-[0.9rem] font-medium"><Icon size={15} className={on ? "text-accent" : "text-ink-3"} />{b.label}</span>
              <span className="mt-0.5 block text-[0.76rem] text-ink-3">{b.short}</span>
            </button>
          ); })}
        </div>
        <p className="mt-2 text-[0.8rem] text-ink-3">Each business becomes its own firm under one account. Names and GSTINs can be changed later in Settings.</p>
      </div>

      <label className="mt-5 block"><span className={label}>Referral code <span className="font-normal text-ink-3">(if someone told you about Sankhya OS)</span></span><input className="field num uppercase" value={f.ref} onChange={set("ref")} placeholder="SOS-XXXXXX" /></label>

      <button className="btn btn-primary mt-6 w-full justify-center !py-3.5" disabled={busy}>{busy ? "Setting up…" : `Start my ${TRIAL_DAYS}-day free trial`}</button>
      {err && <p className="mt-3 text-sm text-neg" role="alert">{err}</p>}
      <p className="mt-3 text-center text-[0.8rem] text-ink-3">Next: bring in your existing data with the Excel template, and add your team by email from the Team page.</p>
    </form>
  );
}
