"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Send } from "lucide-react";
import { LICENSE_API, driveSerial } from "@/lib/license-offline";
import { todayIST } from "@/lib/stone/reminders";
import { INSIGHTS, WA_DEFAULT, WA_HOUR, buildInsights, invoiceMessage, partyNumber, reminderMessage, renderInsights, waLink, waNumber, type InsightKey, type WaLang, type WhatsAppSettings } from "@/lib/stone/whatsapp";
import type { Party, Sale } from "@/lib/stone/types";
import { Drawer, Note, Seg } from "./ui";
import type { Ctx } from "./StoneApp";

/** The language the app is shown in (English or Hindi), for messages written for customers. */
const uiLang = (): WaLang => (typeof document !== "undefined" && document.documentElement.lang === "hi" ? "hi" : "en");

/** The WhatsApp logo, small, in the button's colour. */
export function WaIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="currentColor">
      <path d="M12.04 2a9.9 9.9 0 0 0-8.5 15l-1.4 5 5.2-1.4A9.9 9.9 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3.1.8.8-3-.2-.3a8.2 8.2 0 1 1 7 3.9Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.8-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.5-.3Z" />
    </svg>
  );
}

/** Only the owner sets the WhatsApp summary (any admin on the pen drive). Not in the sample company. */
const canSet = (ctx: Ctx) => ctx.mode !== "demo" && ctx.edit("settings") && (ctx.mode !== "cloud" || !!ctx.me?.isOwner);

async function sendNow(ctx: Ctx, w: WhatsAppSettings): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = ctx.mode === "offline"
      ? await fetch(`${LICENSE_API}/api/stone/whatsapp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ serial: driveSerial(), to: w.number, parts: buildInsights(ctx.root, w.insights, w.lang) }) })
      : await fetch("/api/stone/whatsapp", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return r.ok && j.ok ? { ok: true } : { ok: false, error: j.error ?? "The message could not be sent. Try again." };
  } catch {
    return { ok: false, error: "No internet connection. Try again when you are online." };
  }
}

/**
 * Dashboard → WhatsApp: the owner's number, which insights to get, in English or Hindi. Sent at 8 pm every day:
 * by the server for the website and app, by the pen drive itself when it is open and online after 8 pm.
 */
export function WhatsAppUpdates({ ctx }: { ctx: Ctx }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const w: WhatsAppSettings = { ...WA_DEFAULT, ...ctx.root.settings.whatsapp };
  const [num, setNum] = useState(w.number);
  useEffect(() => { if (open) setNum(w.number); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const preview = useMemo(() => renderInsights(buildInsights(ctx.root, w.insights, w.lang)), [ctx.root, w.insights, w.lang]);
  if (!canSet(ctx)) return null;
  const valid = !!waNumber(num);
  const save = (p: Partial<WhatsAppSettings>) => ctx.update((d) => {
    const x: WhatsAppSettings = { ...WA_DEFAULT, ...d.settings.whatsapp, ...p };
    // Pen drive: count from today, so the first summary comes this evening at the earliest.
    if (ctx.mode === "offline" && p.on && !x.sent) x.sent = "";
    d.settings.whatsapp = x;
  });
  const toggle = (k: InsightKey) => save({ insights: w.insights.includes(k) ? w.insights.filter((x) => x !== k) : [...w.insights, k] });
  const test = async () => {
    if (!valid) return ctx.say("Enter your 10-digit WhatsApp number first.", "neg");
    if (num !== w.number) save({ number: num });
    setBusy(true);
    const res = await sendNow(ctx, { ...w, number: num });
    setBusy(false);
    ctx.say(res.ok ? "Sent. Check your WhatsApp." : res.error!, res.ok ? "good" : "neg");
  };
  return (
    <>
      <button className="btn btn-quiet btn-sm" onClick={() => setOpen(true)}>
        <WaIcon size={14} />WhatsApp{w.on && <span className="num ml-0.5 rounded-full bg-accent px-1.5 text-[0.7rem] font-semibold leading-[1.15rem] text-accent-ink">8 pm</span>}
      </button>
      {open && (
        <Drawer open title="Daily summary on WhatsApp" onClose={() => { if (num !== w.number && valid) save({ number: num }); setOpen(false); }}
          sub={ctx.mode === "offline" ? "Sent at 8 pm when Sankhya OS is open and online, or the next time it is." : "Sent every day at 8 pm, India time."}
          footer={<><button className="btn btn-primary" disabled={!!num && !valid} onClick={() => { if (num !== w.number) save({ number: num }); setOpen(false); }}>Done</button><button className="btn btn-quiet" onClick={test} disabled={busy}><Send size={15} />{busy ? "Sending…" : "Send me one now"}</button></>}>
          <div className="space-y-4">
            <section className="rounded-2xl bg-surface p-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">Send me the day&apos;s summary</div>
                  <p className="mt-0.5 text-[0.86rem] text-ink-2">The figures you pick below, in one message every evening.</p>
                </div>
                <button type="button" role="switch" aria-checked={w.on} aria-label="Daily WhatsApp summary" onClick={() => { if (!w.on && !valid) return ctx.say("Enter your WhatsApp number first.", "neg"); save({ on: !w.on, number: num }); }}
                  className={`focusable relative h-7 w-12 shrink-0 rounded-full transition-colors ${w.on ? "bg-accent" : "bg-surface-3"}`}>
                  <span className={`absolute left-0 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${w.on ? "translate-x-6" : "translate-x-1"}`} />
                </button>
              </div>
              <label className="mt-4 block">
                <span className="mb-1.5 block text-[0.84rem] text-ink-3">Your WhatsApp number</span>
                <div className="flex items-center gap-2">
                  <span className="num rounded-xl bg-surface-2 px-3 py-2.5 text-ink-2">+91</span>
                  <input className="field num" type="tel" inputMode="numeric" value={num.replace(/^\+?91(?=\d{10}$)/, "")} placeholder="98290 12345" onChange={(e) => setNum(e.target.value.replace(/[^\d+ ]/g, "").slice(0, 16))} />
                </div>
                {!!num && !valid && <span className="mt-1 block text-[0.8rem] text-neg">Use your 10-digit mobile number.</span>}
              </label>
              <div className="mt-4">
                <div className="mb-1.5 text-[0.84rem] text-ink-3">Language</div>
                <Seg value={w.lang ?? "en"} onChange={(v: WaLang) => save({ lang: v })} tabs={[{ key: "en", label: "English" }, { key: "hi", label: "हिंदी" }]} />
              </div>
            </section>
            <section className="rounded-2xl bg-surface p-4">
              <div className="font-semibold">What to include</div>
              <ul className="mt-2 divide-y divide-surface-2">
                {INSIGHTS.map((i) => (
                  <li key={i.key}>
                    <label className="flex cursor-pointer items-start gap-3 py-2.5">
                      <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--accent)]" checked={w.insights.includes(i.key)} onChange={() => toggle(i.key)} />
                      <span><span className="font-medium">{i.label}</span><span className="block text-[0.82rem] text-ink-3">{i.hint}</span></span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <div className="mb-1.5 text-[0.84rem] text-ink-3">Today it would read</div>
              {w.insights.length ? <div className="whitespace-pre-wrap rounded-2xl rounded-tl-sm bg-[#dcf8c6] p-3.5 text-[0.88rem] leading-relaxed text-[#111b21] dark:bg-[#005c4b] dark:text-[#e9edef]">{preview.replace(/\*([^*]+)\*/g, "$1").replace(/_([^_]+)_/g, "$1")}</div> : <Note>Tick at least one thing to include.</Note>}
            </section>
          </div>
        </Drawer>
      )}
    </>
  );
}

/** Pen drive: sends the 8 pm summary when it is open and online after 8 pm, once a day. */
export function WhatsAppSender({ ctx }: { ctx: Ctx }) {
  const busy = useRef(false);
  const latest = useRef(ctx);
  latest.current = ctx;
  useEffect(() => {
    const run = async () => {
      const c = latest.current;
      const w = c.root.settings.whatsapp;
      if (busy.current || !navigator.onLine || c.mode !== "offline" || !w?.on || !waNumber(w.number) || !w.insights?.length) return;
      const today = todayIST();
      const hourIST = new Date(Date.now() + 5.5 * 3600e3).getUTCHours();
      if (w.sent === today || hourIST < WA_HOUR) return;
      busy.current = true;
      const res = await sendNow(c, { ...WA_DEFAULT, ...w });
      busy.current = false;
      if (res.ok) c.update((d) => { d.settings.whatsapp = { ...WA_DEFAULT, ...d.settings.whatsapp, sent: today }; });
    };
    const t = setTimeout(run, 10000);
    const h = setInterval(run, 15 * 60e3);
    window.addEventListener("online", run);
    return () => { clearTimeout(t); clearInterval(h); window.removeEventListener("online", run); };
  }, []);
  return null;
}

/**
 * Invoice → "Send on WhatsApp": makes the invoice PDF and shares it with the message (phones and Windows can hand it
 * straight to WhatsApp); where sharing a file is not possible, downloads the PDF and opens the chat with the message.
 */
export function SendInvoiceWhatsApp({ ctx, sale, total, area }: { ctx: Ctx; sale: Sale; total: number; area: () => HTMLElement | null }) {
  const [busy, setBusy] = useState(false);
  const c = ctx.db.parties.find((p) => p.id === sale.customerId);
  const number = partyNumber(c);
  const go = async () => {
    setBusy(true);
    const text = invoiceMessage(ctx.root, sale, total, uiLang());
    let file: File | null = null;
    try { const el = area(); if (el) file = await pdfOf(el, `${sale.invoiceNo.replace(/[^\w-]+/g, "_")}.pdf`); } catch (e) { console.error("invoice pdf", e); }
    setBusy(false);
    if (file && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], text, title: `Invoice ${sale.invoiceNo}` }); return; } catch (e) { if ((e as Error).name === "AbortError") return; }
    }
    if (file) { const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    window.open(number ? waLink(number, text) : `https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
    ctx.say(file ? "The PDF was saved: attach it in the WhatsApp chat." : "WhatsApp opened with the invoice details.", "plain");
  };
  return <button className="btn btn-quiet" onClick={go} disabled={busy} title={number ? `To +${number}` : "Pick the chat in WhatsApp"}><WaIcon />{busy ? "Making PDF…" : "Send on WhatsApp"}</button>;
}

/** Customer ledger → "Remind on WhatsApp": the open bills and the total, from the business's own WhatsApp. */
export function RemindWhatsApp({ ctx, party, small }: { ctx: Ctx; party: Party; small?: boolean }) {
  const number = partyNumber(party);
  return (
    <button className={`btn btn-quiet ${small ? "btn-sm" : ""}`} title={number ? `Send a payment reminder to +${number}` : "No phone number for this customer"}
      onClick={(e) => { e.stopPropagation(); window.open(number ? waLink(number, reminderMessage(ctx.root, party, uiLang())) : `https://wa.me/?text=${encodeURIComponent(reminderMessage(ctx.root, party, uiLang()))}`, "_blank", "noopener"); }}>
      <WaIcon size={small ? 13 : 15} />{small ? "Remind" : "Remind on WhatsApp"}
    </button>
  );
}

/** The invoice as it prints, as an A4 PDF file. Drawn at computer width, so one sent from a phone looks the same. */
async function pdfOf(el: HTMLElement, name: string): Promise<File> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  const canvas = await html2canvas(el, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false, windowWidth: 1200 });
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const W = 190, H = (canvas.height * W) / canvas.width, page = 277;
  const img = canvas.toDataURL("image/jpeg", 0.92);
  for (let y = 0; y < H; y += page) {
    if (y) pdf.addPage();
    pdf.addImage(img, "JPEG", 10, 10 - y, W, H);
  }
  return new File([pdf.output("blob")], name, { type: "application/pdf" });
}
