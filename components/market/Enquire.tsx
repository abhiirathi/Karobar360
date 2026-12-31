"use client";
import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { numText } from "@/lib/market/calc";
import { track } from "@/lib/track";

export type Ask = { yard: string; id: string; name: string; code: string; company: string; slabIds?: string[]; slabs?: number; sqft?: number };
export type Seller = { yard: string; company: string; whatsapp?: string; sample?: boolean };
const WANTS = [["price", "Best price"], ["visit", "Visit to see it"], ["sample", "Sample piece"], ["hold", "Hold for me"], ["callback", "Call me back"]] as const;
const ROLES = ["Homeowner", "Architect", "Interior designer", "Builder or contractor", "Stone dealer", "Exporter or importer"];
const ME = "sankhya.market.me";
type Me = { name: string; phone: string; email: string; city: string; role: string };

const L = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-[0.88rem] text-ink-2">{children}</span>;

/** The buyer's own details, remembered on this device only. */
export function useMe() {
  const [me, set] = useState<Me>({ name: "", phone: "", email: "", city: "", role: "" });
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(ME) ?? "null"); if (v && typeof v === "object") set((o) => ({ ...o, ...v })); } catch {} }, []);
  const put = (p: Partial<Me>) => set((o) => { const n = { ...o, ...p }; try { localStorage.setItem(ME, JSON.stringify(n)); } catch {} return n; });
  return [me, put] as const;
}

export function MeFields({ me, put, bad }: { me: Me; put: (p: Partial<Me>) => void; bad?: { field: string; text: string } | null }) {
  const err = (f: string) => (bad?.field === f ? <span className="mt-1 block text-[0.86rem] text-neg">{bad.text}</span> : null);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className={`block ${bad?.field === "name" ? "field-err" : ""}`}><L>Your name</L><input className="field" autoComplete="name" value={me.name} onChange={(e) => put({ name: e.target.value })} />{err("name")}</label>
      <label className={`block ${bad?.field === "phone" ? "field-err" : ""}`}><L>Mobile number</L><input className="field num" type="tel" autoComplete="tel" inputMode="tel" value={me.phone} onChange={(e) => put({ phone: e.target.value })} />{err("phone")}</label>
      <label className="block"><L>City</L><input className="field" autoComplete="address-level2" value={me.city} onChange={(e) => put({ city: e.target.value })} /></label>
      <label className="block"><L>You are</L><select className="field" value={me.role} onChange={(e) => put({ role: e.target.value })}><option value="">Choose</option>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></label>
      <label className={`block sm:col-span-2 ${bad?.field === "email" ? "field-err" : ""}`}><L>Email, if you prefer a written quote</L><input className="field" type="email" autoComplete="email" value={me.email} onChange={(e) => put({ email: e.target.value })} />{err("email")}</label>
    </div>
  );
}
/** A field people never see: bots fill it. */
export const Trap = ({ r }: { r: React.RefObject<HTMLInputElement | null> }) => <input ref={r} name="website_url" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />;

export async function send(body: Record<string, unknown>): Promise<{ ok: true; sent: string[]; sample?: boolean; failed?: string[] } | { ok: false; error: string; field?: string }> {
  try {
    const r = await fetch("/api/market/enquire", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) track("Contact", { content_name: "Marketplace enquiry" });
    return r.ok && j.ok ? j : { ok: false, error: j.error ?? "We could not send that. Try again in a minute.", field: j.field };
  } catch { return { ok: false, error: "No connection. Your details are still here; try again when you are online." }; }
}

export const waText = (s: Seller, items: Ask[], extra = "") => `Hello ${s.company}, I saw ${items.length ? items.map((i) => `${i.name}${i.code ? ` (${i.code})` : ""}${i.slabs ? `, ${i.slabs} slabs` : ""}${i.sqft ? `, ${Math.round(i.sqft)} sq ft` : ""}`).join("; ") : "your page"} on the SankhyaOS marketplace.${extra ? ` ${extra}` : " Is it available, and what is your best price?"}`;
export const waHref = (n: string, t: string) => `https://wa.me/${n.length === 10 ? `91${n}` : n}?text=${encodeURIComponent(t)}`;
export const hit = (yard: string, k: "v" | "w", id = "") => { try { const b = JSON.stringify({ y: yard, k, id }); if (!navigator.sendBeacon?.("/api/market/hit", b)) void fetch("/api/market/hit", { method: "POST", body: b, keepalive: true }); } catch {} };

/** Enquiry form over the page: about some slabs, or a company. Several companies' stones go out as one enquiry each. */
export default function Enquire({ open, onClose, items, seller, want: want0 = "price", onSent }: { open: boolean; onClose: () => void; items: Ask[]; seller?: Seller; want?: string; onSent?: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null), trap = useRef<HTMLInputElement>(null), t0 = useRef(0);
  const [me, put] = useMe();
  const [want, setWant] = useState(want0), [message, setMessage] = useState(""), [day, setDay] = useState(""), [slot, setSlot] = useState("Morning"), [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ field: string; text: string } | null>(null), [done, setDone] = useState<{ sent: string[]; sample?: boolean; failed?: string[] } | null>(null);
  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (open && !d.open) { setWant(want0); setErr(null); setDone(null); t0.current = Date.now(); d.showModal(); }
    if (!open && d.open) d.close();
  }, [open, want0]);
  const names = [...new Set(items.map((i) => i.company))];
  const to = seller?.company ?? (names.length === 1 ? names[0] : `${names.length} suppliers`);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr(null);
    const visit = want === "visit" && day ? `Wants to visit on ${new Date(`${day}T12:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}, ${slot.toLowerCase()}.` : "";
    const r = await send({ ...me, message: [visit, message].filter(Boolean).join(" "), want, yard: seller?.yard, items: items.map((i) => ({ yard: i.yard, id: i.id, slabIds: i.slabIds, sqft: i.sqft })), website_url: trap.current?.value, t: Date.now() - t0.current });
    setBusy(false);
    if (!r.ok) { setErr({ field: r.field ?? "", text: r.error }); return; }
    setDone(r); onSent?.();
  };
  const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);
  return (
    <dialog ref={dlg} onClose={onClose} onClick={(e) => { if (e.target === dlg.current) onClose(); }} aria-label={`Enquiry to ${to}`}
      className="site m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-transparent p-0 text-ink backdrop:bg-black/55 sm:m-auto sm:h-fit sm:max-h-[92dvh] sm:max-w-xl sm:rounded-[20px]" style={{ background: "transparent" }}>
      {open && (
        <div className="sheet-in min-h-full bg-ground p-5 sm:p-7">
          <div className="flex items-start gap-4">
            <h2 className="text-[1.4rem] font-semibold leading-tight tracking-tight">{done ? "Enquiry sent" : seller?.sample ? "Ask for a stone like this" : `Ask ${to}`}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="focusable ml-auto grid size-10 shrink-0 place-items-center rounded-full bg-surface hover:bg-surface-2"><X size={18} /></button>
          </div>
          {done ? (
            <div className="pb-2 pt-4">
              <span className="grid size-12 place-items-center rounded-full bg-accent text-accent-ink"><Check size={24} /></span>
              <p className="mt-4 text-[1.05rem]">{done.sent.length ? `${list(done.sent)} ${done.sent.length === 1 ? "has" : "have"} your number and what you asked for. They call or message you with an answer.` : done.sample ? "This was sample stock, so our team has your request and will look for a real match among the suppliers." : "Your enquiry is in."}</p>
              {!!done.failed?.length && <p className="mt-2 text-neg">We could not reach {list(done.failed)}. Try again in a minute.</p>}
              <div className="mt-6 flex flex-wrap gap-2">
                {seller?.whatsapp && <a className="btn btn-primary" target="_blank" rel="noreferrer" href={waHref(seller.whatsapp, waText(seller, items))} onClick={() => hit(seller.yard, "w")}><WhatsAppIcon size={17} />Continue on WhatsApp</a>}
                <button type="button" className="btn btn-quiet" onClick={onClose}>Back to the stones</button>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="relative mt-4">
              <Trap r={trap} />
              {items.length > 0 && <ul className="mb-5 divide-y divide-surface-2 rounded-2xl bg-surface px-4">{items.map((i) => <li key={`${i.yard}/${i.id}`} className="flex items-baseline justify-between gap-4 py-2.5 text-[0.95rem]"><span className="min-w-0 truncate font-medium">{i.name} <span className="font-normal text-ink-3">{i.code}</span></span><span className="num shrink-0 text-ink-2">{i.slabs ? `${i.slabs} slab${i.slabs === 1 ? "" : "s"}, ` : ""}{i.sqft ? `${Math.round(i.sqft)} sq ft` : names.length > 1 ? i.company : ""}</span></li>)}</ul>}
              <div role="group" aria-label="What you want" className="mb-5 flex flex-wrap gap-1.5">{WANTS.map(([k, l]) => <button key={k} type="button" className="chip focusable" data-on={want === k} aria-pressed={want === k} onClick={() => setWant(k)}>{l}</button>)}</div>
              {want === "visit" && <div className="mb-4 grid gap-3 rounded-2xl bg-accent-soft p-4 sm:grid-cols-2"><label className="block"><L>Which day suits you</L><input type="date" className="field num" min={new Date(Date.now() + 19800000).toISOString().slice(0, 10)} value={day} onChange={(e) => setDay(e.target.value)} /></label><label className="block"><L>Time</L><select className="field" value={slot} onChange={(e) => setSlot(e.target.value)}>{["Morning", "Afternoon", "Evening"].map((x) => <option key={x}>{x}</option>)}</select></label><p className="text-[0.88rem] text-ink-2 sm:col-span-2">The supplier confirms the time and place with you before you travel.</p></div>}
              <MeFields me={me} put={(p) => { put(p); setErr(null); }} bad={err} />
              <label className="mt-3 block"><span className="mb-1 block text-[0.88rem] text-ink-2">Anything they should know</span><textarea className="field" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Where it will be used, how much you need, when" /></label>
              {err && !["name", "phone", "email"].includes(err.field) && <p role="alert" className="mt-3 rounded-xl bg-neg-soft px-4 py-2.5 text-[0.95rem]">{err.text}</p>}
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
                <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Sending…" : "Send enquiry"}</button>
                <p className="max-w-[34ch] text-[0.84rem] text-ink-3">{seller?.sample ? "Goes to the SankhyaOS team." : `Only ${names.length > 1 && !seller ? "these suppliers" : to} and the SankhyaOS team see your details.`}</p>
              </div>
            </form>
          )}
        </div>
      )}
    </dialog>
  );
}

/** Get quotes: goes to up to five companies whose stock fits. */
export function NeedForm({ stone = "", area = "" }: { stone?: string; area?: string }) {
  const [me, put] = useMe();
  const trap = useRef<HTMLInputElement>(null), t0 = useRef(0);
  useEffect(() => { t0.current = Date.now(); }, []);
  const [f, setF] = useState({ stone, use: "", area, budget: "", by: "" }), [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false), [err, setErr] = useState<{ field: string; text: string } | null>(null), [done, setDone] = useState<string[] | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr(null);
    const r = await send({ ...me, kind: "need", message, need: { stone: f.stone, use: f.use, area: Number(f.area) || 0, budget: Number(f.budget) || 0, by: f.by }, website_url: trap.current?.value, t: Date.now() - t0.current });
    setBusy(false);
    if (!r.ok) setErr({ field: r.field ?? "", text: r.error }); else setDone(r.sent);
  };
  if (done) return (
    <div className="rounded-[20px] bg-surface p-7 text-ink sm:p-9">
      <span className="grid size-12 place-items-center rounded-full bg-accent text-accent-ink"><Check size={24} /></span>
      <h3 className="mt-5 text-[1.4rem] font-semibold tracking-tight">Sent</h3>
      <p className="mt-2 max-w-[48ch] text-ink-2">{done.length ? `Sent to ${done.join(", ")}. They have stone that fits and will contact you with a price.` : "No listed supplier has this in stock today. Our team has your requirement and will look for it."}</p>
      <button type="button" className="btn btn-quiet mt-6" onClick={() => { setDone(null); setF({ stone: "", use: "", area: "", budget: "", by: "" }); setMessage(""); }}>Post another</button>
    </div>
  );
  return (
    <form onSubmit={submit} noValidate className="relative rounded-[20px] bg-surface p-5 text-ink sm:p-8">
      <Trap r={trap} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={`block sm:col-span-2 ${err?.field === "stone" ? "field-err" : ""}`}><L>Stone or colour</L><input className="field" value={f.stone} onChange={(e) => { setF({ ...f, stone: e.target.value }); setErr(null); }} placeholder="White marble with grey veins, Black Galaxy" />{err?.field === "stone" && <span className="mt-1 block text-[0.86rem] text-neg">{err.text}</span>}</label>
        <label className="block"><L>Where it will go</L><select className="field" value={f.use} onChange={(e) => setF({ ...f, use: e.target.value })}><option value="">Choose</option>{["Floor", "Kitchen counter", "Feature wall", "Bathroom", "Stairs", "Outdoor or facade", "For resale"].map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="block"><L>Area, sq ft</L><input className="field num" inputMode="decimal" value={f.area} onChange={(e) => setF({ ...f, area: numText(e.target.value) })} /></label>
        <label className="block"><L>Budget, ₹ per sq ft</L><input className="field num" inputMode="decimal" value={f.budget} onChange={(e) => setF({ ...f, budget: numText(e.target.value) })} placeholder="Leave empty if not sure" /></label>
        <label className="block"><L>Needed by</L><select className="field" value={f.by} onChange={(e) => setF({ ...f, by: e.target.value })}><option value="">Choose</option>{["This week", "This month", "In 1 to 3 months", "Still planning"].map((x) => <option key={x}>{x}</option>)}</select></label>
      </div>
      <div className="mt-3"><MeFields me={me} put={(p) => { put(p); setErr(null); }} bad={err} /></div>
      <label className="mt-3 block"><L>More about the job</L><textarea className="field" rows={2} value={message} onChange={(e) => setMessage(e.target.value)} /></label>
      {err && !["name", "phone", "email", "stone"].includes(err.field) && <p role="alert" className="mt-3 rounded-xl bg-neg-soft px-4 py-2.5 text-[0.95rem]">{err.text}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Sending…" : "Ask for quotes"}</button>
        <p className="max-w-[40ch] text-[0.84rem] text-ink-3">Your details go to at most five suppliers with matching stock, and to the SankhyaOS team.</p>
      </div>
    </form>
  );
}
