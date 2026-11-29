"use client";
import { useState } from "react";
import { Lock } from "lucide-react";
import Logo from "@/components/Logo";

export default function AdminLogin() {
  const [f, setF] = useState({ user: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.user || !f.password) return setErr("Enter the username and password.");
    setBusy(true); setErr("");
    const r = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) }).catch(() => null);
    if (r?.ok) { window.location.reload(); return; }
    setErr(r?.status === 401 ? "Wrong username or password." : "Could not sign in. Try again.");
    setBusy(false);
  };
  return (
    <main className="grid min-h-screen place-items-center px-5">
      <form onSubmit={go} className="w-full max-w-sm rounded-[28px] bg-surface p-7 sm:p-9">
        <Logo />
        <div className="mt-6 grid h-10 w-10 place-items-center rounded-full bg-surface-2 text-ink-2"><Lock size={18} /></div>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">Karobar360 admin</h1>
        <p className="mt-1 text-[0.92rem] text-ink-2">Installs, activation codes and referrals.</p>
        <label className="mt-6 block"><span className="mb-1.5 block text-[0.84rem] font-medium">Username</span>
          <input className="field" autoComplete="username" autoCapitalize="none" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} autoFocus /></label>
        <label className="mt-4 block"><span className="mb-1.5 block text-[0.84rem] font-medium">Password</span>
          <input className="field" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        {err && <p className="mt-3 text-[0.86rem] text-neg" role="alert">{err}</p>}
        <button className="btn btn-primary mt-6 w-full" disabled={busy}>{busy ? "Checking…" : "Open admin"}</button>
      </form>
    </main>
  );
}
