"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Eye, EyeOff, ImagePlus, Settings2, Store } from "lucide-react";
import type { OwnStock } from "@/lib/market/types";
import { Roll, useLiveMap } from "../live";
import { useWhere } from "../where";

type Seg = { k: keyof OwnStock; l: string; c: string; d: string };
const PARTS: Seg[] = [
  { k: "shown", l: "Free for buyers", c: "#7fd6ae", d: "On this page now" },
  { k: "kept", l: "Reserved", c: "#e7c46a", d: "Kept for a customer, so not offered" },
  { k: "unit", l: "At the unit", c: "#8fb4d9", d: "Goes on sale when you send it to distribution" },
  { k: "hidden", l: "Hidden by you", c: "#9aa8a0", d: "Off the page by your own choice" },
];

/**
 * Only the company itself sees this, on top of its own page: its stock as SankhyaOS has it, how much of it buyers can take,
 * and the switch that opens the page to them.
 */
export default function OwnerBar({ start, on: was, listed, down, firm, firms, can, preview }: { start: OwnStock; on: boolean; /** on the shared marketplace too */ listed: boolean; /** taken down by us: the company cannot open it itself */ down: boolean; firm: string; firms: { id: string; name: string }[]; can: boolean; preview: boolean }) {
  const { main } = useWhere(), live = useLiveMap(), o = live.own ?? start, router = useRouter();
  const [set, setSet] = useState<boolean | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [open, setOpen] = useState(false);
  const on = set ?? live.on ?? was, parts = PARTS.filter((p) => o[p.k] > 0).map((p) => (p.k === "shown" && !on ? { ...p, l: "Free to sell", d: "Buyers see it once the page is on" } : p)), sum = Math.max(1, parts.reduce((a, p) => a + o[p.k], 0)), q = firm ? `?firm=${encodeURIComponent(firm)}` : "";
  const flip = async () => {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/market/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ firm, on: !on }) }), j = await r.json().catch(() => ({}));
      if (r.ok) { setSet(!on); router.refresh(); } else setErr(j.error ?? "Could not save. Try again.");
    } catch { setErr("No connection. Try again when you are online."); }
    setBusy(false);
  };
  return (
    <section aria-label="Your page" className="mk-owner text-white">
      <div className="mk-wrap py-3.5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="focusable flex items-center gap-2 rounded-full text-left"><span className="num text-[0.98rem]"><b className="text-[1.15rem] font-semibold"><Roll n={o.sqft || o.blocks} /></b> {o.sqft || !o.blocks ? "sq ft" : o.blocks === 1 ? "block" : "blocks"} in your SankhyaOS stock</span><ChevronDown size={16} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} /></button>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {firms.length > 1 && <label className={open ? "" : "max-sm:hidden"}><span className="sr-only">Firm</span><select className="h-9 max-w-56 rounded-full bg-white/12 px-3.5 text-[0.88rem] text-white [&>option]:text-black" value={firm} onChange={(e) => { window.location.href = `${main}/marketplace/open?firm=${encodeURIComponent(e.target.value)}`; }}>{firms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
            <button type="button" role="switch" aria-checked={on} disabled={!can || busy || down} onClick={flip} title={can ? undefined : "Only the owner, or someone who can change company settings, can do this"} className={`focusable flex h-9 items-center gap-2 rounded-full px-3.5 text-[0.88rem] font-medium transition-colors ${on ? "bg-[#7fd6ae] text-[#0a2318]" : "bg-white text-[#12241c]"}`}>{on ? <Eye size={15} /> : <EyeOff size={15} />}{busy ? "Saving…" : down ? "Taken down by SankhyaOS" : on ? "Buyers can see this page" : "Show this page to buyers"}</button>
            {on && <a href={`${main}/stone?v=settings&t=market`} title="Change this in Settings, Marketplace" className={`focusable flex h-9 items-center gap-2 rounded-full bg-white/12 px-3.5 text-[0.88rem] font-medium hover:bg-white/20 ${open ? "" : "max-sm:hidden"}`}><Store size={15} />{listed ? "On the marketplace" : "Not on the marketplace"}</a>}
            <a href={`${main}/marketplace/manage${q}`} className={`focusable flex h-9 items-center gap-2 rounded-full bg-white/12 px-3.5 text-[0.88rem] font-medium hover:bg-white/20 ${open ? "" : "max-sm:hidden"}`}><Settings2 size={15} />Edit page</a>
          </div>
        </div>
        <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full bg-white/10" aria-hidden>{PARTS.map((p) => <span key={p.k} className="h-full rounded-full transition-[flex-grow] duration-700 ease-out" style={{ flexGrow: o[p.k] > 0 ? Math.max(0.012, o[p.k] / sum) : 0, flexBasis: 0, background: p.c }} />)}</div>
        <ul className="mt-2.5 flex flex-wrap gap-x-6 gap-y-1 text-[0.88rem] text-white/85">{parts.map((p) => <li key={p.k} className="num flex items-center gap-2" title={p.d}><i aria-hidden className="size-2.5 rounded-full" style={{ background: p.c }} />{p.l} <b className="font-semibold text-white"><Roll n={o[p.k]} /></b></li>)}{o.shownBlocks > 0 && <li className="num">{o.shownBlocks} block{o.shownBlocks === 1 ? "" : "s"}{on ? " on the page" : " free to sell"}</li>}</ul>
        {err && <p role="alert" className="mt-2 text-[0.9rem] text-[#ffc9b8]">{err}</p>}
        {open && <div className="sheet-in mt-3 grid gap-x-8 gap-y-2 border-t border-white/15 pt-3 text-[0.9rem] text-white/85 sm:grid-cols-2">
          {parts.map((p) => <p key={p.k}><b className="font-semibold text-white">{p.l}.</b> {p.d}.</p>)}
          <p><b className="font-semibold text-white">Always in step.</b> Bill, reserve or add slabs in SankhyaOS and this page follows in a few seconds.</p>
          {o.noPhoto > 0 && <p className="flex items-center gap-2"><ImagePlus size={16} className="shrink-0" /><span>{o.noPhoto} lot{o.noPhoto === 1 ? " has" : "s have"} no photo. <a className="underline underline-offset-4" href={`${main}/stone?v=inventory&t=gallery`} target="_blank" rel="noopener">Add photos in the Gallery</a></span></p>}
          <p>Only your team sees this bar. {on ? (preview ? "The marketplace is still a preview, so only the people you gave access to can open the page." : "Everyone else sees the page below.") : "Until you switch it on, nobody outside your company can open the page."}</p>
          <p><b className="font-semibold text-white">Marketplace.</b> {on ? (listed ? "Your stock is on the SankhyaOS marketplace too, without your name." : "Your stock is not on the SankhyaOS marketplace. Only people with your link find this page.") : "Being on the SankhyaOS marketplace is optional."} <a className="underline underline-offset-4" href={`${main}/stone?v=settings&t=market`}>Change it in Settings</a></p>
        </div>}
      </div>
    </section>
  );
}
