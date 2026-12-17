"use client";
import { useState } from "react";
import { KeyRound, Lock } from "lucide-react";
import Logo from "@/components/Logo";
import { offlineAuth } from "@/lib/offline-auth";
import { PEN_DRIVE, waLink } from "@/lib/contact";

/**
 * Pen drive edition: asks for the password each time Sankhya OS opens. The owner's password or this drive's
 * admin password (kept by Sankhya OS) opens it; after the admin password the owner sets a new password.
 * Once the owner has added a team, each person picks their name and uses the password the owner gave them.
 */
export default function OfflineLogin({ company, onDone }: { company: string; onDone: () => void }) {
  const first = !offlineAuth.hasOwner(); // set up before passwords existed: choose one now
  const [step, setStep] = useState<"in" | "new">(first ? "new" : "in");
  const [team] = useState(() => offlineAuth.team().filter((m) => m.active));
  const [who, setWho] = useState(() => { const l = offlineAuth.lastUser(); return team.some((m) => m.id === l) ? l : ""; }); // "": the owner
  const [wrong, setWrong] = useState(0);
  const [pass, setPass] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [byAdmin, setByAdmin] = useState(false);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    const ok = who ? await offlineAuth.checkMember(who, pass) : await offlineAuth.check(pass);
    if (!ok) {
      setWrong(wrong + 1);
      await new Promise((r) => setTimeout(r, Math.min(30, 2 ** Math.max(0, wrong - 2)) * 1000)); // slows down guessing
      setBusy(false);
      return setErr("That password is not right.");
    }
    setBusy(false);
    if (ok === "admin") { setByAdmin(true); setStep("new"); return; }
    offlineAuth.markSignedIn(who || undefined);
    onDone();
  };
  const choose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (p1.trim().length < 6) return setErr("Choose a password of at least 6 characters.");
    if (p1 !== p2) return setErr("The two passwords are not the same.");
    setBusy(true); setErr("");
    await offlineAuth.setOwner(p1);
    await offlineAuth.ensureAdmin();
    offlineAuth.markSignedIn();
    onDone();
  };

  return (
    <div className="grid min-h-screen place-items-center px-5 py-10">
      <div className="w-full max-w-md">
        <Logo href="/stone/offline" />
        <div className="mt-6 rounded-[28px] bg-surface p-7 sm:p-9">
          <div className="grid h-11 w-11 place-items-center rounded-full bg-accent-soft text-accent">{step === "in" ? <Lock size={20} /> : <KeyRound size={20} />}</div>
          <div className="mt-4 text-[0.84rem] font-medium text-ink-3">{company || "Sankhya OS"}</div>
          {step === "in" ? (
            <form onSubmit={signIn}>
              <h1 className="mt-1 text-[1.6rem] font-semibold tracking-tight">{team.length ? "Sign in" : "Enter your password"}</h1>
              {team.length > 0 && (
                <label className="mt-5 block"><span className="mb-1.5 block text-[0.86rem] font-medium">Who is signing in</span>
                  <select className="field" value={who} onChange={(e) => { setWho(e.target.value); setPass(""); setErr(""); }}>
                    <option value="">Owner</option>
                    {team.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.login}</option>)}
                  </select>
                </label>
              )}
              <label className="mt-5 block"><span className="mb-1.5 block text-[0.86rem] font-medium">Password</span>
                <input className="field" type="password" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" />
              </label>
              {err && <p className="mt-2 text-sm text-neg" role="alert">{err}</p>}
              <button className="btn btn-primary mt-5 w-full justify-center" disabled={busy || !pass}>{busy ? "Checking…" : "Open Sankhya OS"}</button>
              {who ? <p className="mt-4 text-[0.84rem] text-ink-2">Forgotten your password? The owner can set a new one in Team.</p> : <p className="mt-4 text-[0.84rem] text-ink-2">If password is forgotten, <a className="font-medium text-accent underline-offset-4 hover:underline" href={waLink(`Hi, I have forgotten the Sankhya OS password${company ? ` for ${company}` : ""}.`, PEN_DRIVE.whatsapp)} target="_blank" rel="noreferrer">contact us</a>.</p>}
            </form>
          ) : (
            <form onSubmit={choose}>
              <h1 className="mt-1 text-[1.6rem] font-semibold tracking-tight">{byAdmin ? "Set a new password" : "Choose a password"}</h1>
              <p className="mt-1 text-[0.9rem] text-ink-2">{byAdmin ? "Opened with the admin password. Choose the owner's new password; it will be asked each time Sankhya OS opens." : "Sankhya OS will ask for it each time it opens."}</p>
              <label className="mt-5 block"><span className="mb-1.5 block text-[0.86rem] font-medium">New password</span>
                <input className="field" type="password" autoFocus value={p1} onChange={(e) => setP1(e.target.value)} autoComplete="new-password" placeholder="At least 6 characters" />
              </label>
              <label className="mt-3 block"><span className="mb-1.5 block text-[0.86rem] font-medium">New password again</span>
                <input className="field" type="password" value={p2} onChange={(e) => setP2(e.target.value)} autoComplete="new-password" />
              </label>
              {err && <p className="mt-2 text-sm text-neg" role="alert">{err}</p>}
              <button className="btn btn-primary mt-5 w-full justify-center" disabled={busy}>{busy ? "Saving…" : "Save and open"}</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
