"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Send, X } from "lucide-react";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { CHAT, waLink } from "@/lib/contact";

/** Pages that show the chat: the public website only. Not the stone app, /admin, shared catalogues or the pen drive edition. */
const SHOW_ON = ["/", "/pricing", "/contact"];

/** Quick questions. Each opens WhatsApp with the message already typed, so the visitor only taps send. */
const QUICK = [
  { label: "Book a free demo", text: "Hello, I'd like a free demo of Sankhya OS for my stone business." },
  { label: "Price for my business", text: "Hello, please share Sankhya OS pricing. My business has: (mine / processing unit / distribution)" },
  { label: "Offline pen drive version", text: "Hello, I want to know about the Sankhya OS offline pen drive version." },
  { label: "Help with my account", text: "Hello, I need help with my Sankhya OS account." },
];

/**
 * Floating "chat with us" bubble. Every reply goes straight to WhatsApp (CHAT in lib/contact.ts),
 * so the visitor talks to us directly. To move it to the WhatsApp Business number later, change CHAT there.
 */
export default function ChatBot() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); toggle.current?.focus(); } };
    window.addEventListener("keydown", onKey);
    panel.current?.querySelector<HTMLElement>("a, input")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (process.env.NEXT_PUBLIC_K360_DESKTOP || !SHOW_ON.includes(path)) return null;

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const text = msg.trim();
    if (!text) return;
    window.open(waLink(text, CHAT.whatsapp), "_blank", "noopener,noreferrer");
    setMsg("");
  };

  return (
    <div className="no-print fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open && (
        <div ref={panel} id="chat-panel" role="dialog" aria-label="Chat with Sankhya OS on WhatsApp"
          className="w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-surface-3 bg-surface shadow-[0_18px_50px_-12px_rgba(0,0,0,0.35)]">
          <div className="flex items-center gap-3 bg-night px-4 py-3.5 text-night-ink">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#25D366] text-white"><WhatsAppIcon size={19} /></span>
            <div className="min-w-0 leading-tight">
              <p className="font-semibold">Sankhya OS</p>
              <p className="text-[0.8rem] opacity-75">Chat directly with Abhishek on WhatsApp</p>
            </div>
            <button type="button" onClick={() => { setOpen(false); toggle.current?.focus(); }} aria-label="Close chat"
              className="focusable ml-auto grid size-9 place-items-center rounded-full opacity-80 transition-opacity hover:opacity-100"><X size={18} /></button>
          </div>

          <div className="space-y-3 bg-surface-2 px-4 py-4">
            <p className="max-w-[88%] rounded-2xl rounded-tl-md bg-surface px-3.5 py-2.5 text-[0.92rem] text-ink shadow-sm">
              Namaste! How can we help your stone business? Pick a question or type your own. You can write in Hindi too.
            </p>
            <div className="flex flex-col items-end gap-2">
              {QUICK.map((q) => (
                <a key={q.label} href={waLink(q.text, CHAT.whatsapp)} target="_blank" rel="noreferrer"
                  className="focusable rounded-full border border-accent/40 bg-surface px-3.5 py-2 text-[0.88rem] font-medium text-accent transition-colors hover:bg-accent-soft">
                  {q.label}
                </a>
              ))}
            </div>
          </div>

          <form onSubmit={send} className="flex items-center gap-2 border-t border-surface-3 px-3 py-3">
            <input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Type your question…" aria-label="Your question"
              className="min-w-0 flex-1 rounded-full bg-surface-2 px-4 py-2.5 text-[0.92rem] text-ink outline-none placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-accent" />
            <button type="submit" disabled={!msg.trim()} aria-label="Send on WhatsApp"
              className="btn btn-primary grid size-10 shrink-0 place-items-center p-0"><Send size={17} /></button>
          </form>
        </div>
      )}

      <button ref={toggle} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="chat-panel"
        aria-label={open ? "Close chat" : "Chat with us on WhatsApp"}
        className="btn grid size-14 place-items-center rounded-full bg-[#25D366] p-0 text-white shadow-[0_10px_30px_-8px_rgba(0,0,0,0.45)] hover:opacity-90">
        {open ? <X size={24} /> : <WhatsAppIcon size={28} />}
      </button>
    </div>
  );
}
