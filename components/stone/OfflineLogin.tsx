"use client";
import { useState } from "react";
import { KeyRound, Lock } from "lucide-react";
import Logo from "@/components/Logo";
import { offlineAuth } from "@/lib/offline-auth";
import { penDrivePhones } from "@/lib/contact";

/**
 * Pen drive edition: asks for the password each time Karobar360 opens. The owner's password or this drive's
 * admin password (kept by Karobar360) opens it; after the admin password the owner sets a new password.
 */
export default function OfflineLogin({ company, onDone }: { company: string; onDone: () => void }) {
  const first = !offlineAuth.hasOwner(); // set up before passwords existed: choose one now
  const [step, setStep] = useState<"in" | "new">(first ? "new" : "in");
  const [pass, setPass] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [byAdmin, setByAdmin] = useState(false);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    const who = await offlineAuth.check(pass);
    if (!who) {
      await new Promise((r) => setTimeout(r, 1000)); // slows down guessing
      setBusy(false);
      return setErr("That password is not right.");
    }
    setBusy(false);
    if (who === "admin") { setByAdmin(true); setStep("new"); return; }
    offlineAuth.markSignedIn();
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
        <Logo />
        <div className="mt-6 rounded-[28px] bg-surface p-7 sm:p-9">
          <div className="grid h-11 w-11 place-items-center rounded-full bg-accent-soft text-accent">{step === "in" ? <Lock size={20} /> : <KeyRound size={20} />}</div>
          <div className="mt-4 text-[0.84rem] font-medium text-ink-3">{company || "Karobar360"}</div>
          {step === "in" ? (
            <form onSubmit={signIn}>
              <h1 className="mt-1 text-[1.6rem] font-semibold tracking-tight">Enter your password</h1>
              <label className="mt-5 block"><span className="mb-1.5 block text-[0.86rem] font-medium">Password</span>
                <input className="field" type="password" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" />
              </label>
              {err && <p className="mt-2 text-sm text-neg" role="alert">{err}</p>}
              <button className="btn btn-primary mt-5 w-full justify-center" disabled={busy || !pass}>{busy ? "Checking…" : "Open Karobar360"}</button>
              <p className="mt-4 text-[0.84rem] text-ink-2">Forgot your password? Contact the provider at <b className="num">{penDrivePhones()}</b>. They can open it for you with this drive&apos;s admin password, and you then choose a new one.</p>
            </form>
          ) : (
            <form onSubmit={choose}>
              <h1 className="mt-1 text-[1.6rem] font-semibold tracking-tight">{byAdmin ? "Set a new password" : "Choose a password"}</h1>
              <p className="mt-1 text-[0.9rem] text-ink-2">{byAdmin ? "Opened with the admin password. Choose the owner's new password; it will be asked each time Karobar360 opens." : "Karobar360 will ask for it each time it opens."}</p>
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
