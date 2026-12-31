"use client";
import { useEffect, useRef, useState } from "react";
import { CalendarCheck, CheckCircle2 } from "lucide-react";
import { savedRef } from "@/lib/license";
import { track } from "@/lib/track";

const BUSINESS = ["Mine / quarry", "Manufacturing unit", "Distribution / depot", "Import and export", "Two or more of these"];
const TEAM = ["1 to 5", "6 to 20", "21 to 50", "More than 50"];

/** "Ask for a quote" card: books a free demo. The request is saved and emailed to the Sankhya OS team. */
const COPY = {
  quote: { title: "Ask for a quote", intro: "Tell us about your stone business. We will call you with a quote and show you Sankhya OS.", button: "Book my free demo" },
  demo: { title: "Contact us for a demo", intro: "Tell us about your stone business. We will call you to fix a time and show you Sankhya OS on your own stock.", button: "Request a demo" },
};

export default function QuoteForm({ prefill, kind = "quote", compact = false }: { prefill?: { name?: string; company?: string; phone?: string; email?: string }; kind?: "quote" | "demo"; compact?: boolean }) {
  const copy = COPY[kind];
  const [f, setF] = useState({ name: prefill?.name ?? "", company: prefill?.company ?? "", email: prefill?.email ?? "", phone: (prefill?.phone ?? "").replace(/^\+?91/, ""), business: "", team: "6 to 20", website_url: "" });
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [err, setErr] = useState<{ field?: string; text: string } | null>(null);
  const shownAt = useRef(0);
  useEffect(() => { shownAt.current = Date.now(); }, []);
  const set = (k: keyof typeof f, v: string) => { setF((p) => ({ ...p, [k]: v })); if (err?.field === k) setErr(null); };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const phone = f.phone.replace(/\D/g, "");
    if (!f.name.trim()) return setErr({ field: "name", text: "Please enter your name." });
    if (!f.company.trim()) return setErr({ field: "company", text: "Please enter your company." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setErr({ field: "email", text: "Please enter a work email we can reply to." });
    if (phone.length !== 10) return setErr({ field: "phone", text: "Please enter a 10-digit mobile number." });
    if (!f.business) return setErr({ field: "business", text: "Pick what your business does." });
    setErr(null);
    setState("busy");
    const r = await fetch("/api/request", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, name: f.name.trim(), company: f.company.trim(), email: f.email.trim(), phone: `+91 ${phone}`, website_url: f.website_url, t: Date.now() - shownAt.current, details: { Business: f.business, "People who will use it": f.team, "Referral code": savedRef(), Page: typeof window !== "undefined" ? window.location.pathname : "" } }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok) { track("Lead", { content_name: kind === "quote" ? "Quote request" : "Demo request" }); setState("done"); }
    else { setState("idle"); setErr({ text: (j as { error?: string }).error ?? (r ? "Something went wrong on our side. Please try again, or WhatsApp us." : "Could not send. Check the internet connection and try again.") }); }
  };

  const label = "mb-1.5 block text-[0.86rem] font-medium text-ink";
  const bad = (k: string) => (err?.field === k ? "!border-neg" : "");
  return (
    <div className={`rounded-[28px] border border-surface-2 bg-surface p-6 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.25)] ${compact ? "sm:p-7" : "sm:p-8"}`}>
      {state === "done" ? (
        <div className="py-6">
          <CheckCircle2 size={28} className="text-accent" />
          <h2 className="mt-4 text-[1.6rem] font-semibold tracking-tight">Thank you, {f.name.split(" ")[0]}.</h2>
          <p className="mt-2 text-ink-2">We have your request. We will call you on +91 {f.phone.replace(/\D/g, "")} to fix a time for the demo{kind === "quote" ? ` and send the quote to ${f.email}` : ""}.</p>
        </div>
      ) : (
        <form onSubmit={send} noValidate>
          <h2 className={`font-semibold tracking-tight ${compact ? "text-[1.5rem] sm:text-[1.65rem]" : "text-[1.75rem] sm:text-[2rem]"}`}>{copy.title}</h2>
          <p className="mt-2 text-ink-2">{copy.intro}</p>
          <div className={`grid sm:grid-cols-2 ${compact ? "mt-5 items-end gap-3.5" : "mt-6 gap-4"}`}>
            <label className="block"><span className={label}>Your name</span><input className={`field ${bad("name")}`} value={f.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" /></label>
            <label className="block"><span className={label}>Company</span><input className={`field ${bad("company")}`} value={f.company} onChange={(e) => set("company", e.target.value)} autoComplete="organization" /></label>
            <label className={`block ${compact ? "" : "sm:col-span-2"}`}><span className={label}>Work email</span><input className={`field ${bad("email")}`} type="email" inputMode="email" value={f.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" /></label>
            <label className={`block ${compact ? "" : "sm:col-span-2"}`}><span className={label}>Phone</span>
              <div className="relative"><span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3">+91</span><input className={`field num !pl-12 ${bad("phone")}`} type="tel" inputMode="tel" value={f.phone} onChange={(e) => set("phone", e.target.value.replace(/[^\d ]/g, "").slice(0, 12))} autoComplete="tel-national" /></div>
            </label>
            <label className="block"><span className={label}>What does your business do?</span>
              <select className={`field ${bad("business")}`} value={f.business} onChange={(e) => set("business", e.target.value)}><option value="">Choose</option>{BUSINESS.map((o) => <option key={o}>{o}</option>)}</select>
            </label>
            <label className="block"><span className={label}>People who will use it</span>
              <select className="field" value={f.team} onChange={(e) => set("team", e.target.value)}>{TEAM.map((o) => <option key={o}>{o}</option>)}</select>
            </label>
          </div>
          <input type="text" name="website_url" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={f.website_url} onChange={(e) => set("website_url", e.target.value)} />
          <button type="submit" disabled={state === "busy"} className={`btn btn-primary w-full !py-3.5 text-[1.02rem] ${compact ? "mt-5" : "mt-6"}`}><CalendarCheck size={17} />{state === "busy" ? "Sending…" : copy.button}</button>
          {err && <p className="mt-3 text-sm text-neg" role="alert">{err.text}</p>}
          <p className="mt-3 text-center text-[0.8rem] text-ink-3">No payment needed. We reply within one working day.</p>
        </form>
      )}
    </div>
  );
}
