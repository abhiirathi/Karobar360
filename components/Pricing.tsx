"use client";
import { Check, Mail, MessageCircle, Phone } from "lucide-react";
import QuoteForm from "@/components/QuoteForm";
import { CALL_PHONES, mailLink, waLink } from "@/lib/contact";

// Pricing section: no packages or prices are shown publicly; customers contact us for a quote.
// One screen: the offer and what every plan includes on the left, the quote form on the right.
// Used on /pricing (as the page's hero) and in the app's Pricing tab.

const ALL = [
  "Website, phone and desktop app",
  "Block tracing, quarry to invoice",
  "GST invoice and e-way bill files",
  "QR labels for every block",
  "Team logins by role",
  "Data backup any time",
];

export function ContactButtons({ topic = "pricing", company }: { topic?: string; company?: string }) {
  const hello = `Hi, I'd like to know about Sankhya OS ${topic}${company ? ` for ${company}` : ""}.`;
  return (
    <div className="flex flex-wrap gap-2">
      <a href={waLink(hello)} target="_blank" rel="noreferrer" className="btn btn-primary"><MessageCircle size={16} />WhatsApp us</a>
      {CALL_PHONES.map((p) => <a key={p.whatsapp} href={`tel:+${p.whatsapp}`} className="btn btn-quiet"><Phone size={16} /><span className="num">{p.phoneLabel}</span></a>)}
      <a href={mailLink("Sankhya OS pricing", hello)} className="btn btn-quiet"><Mail size={16} />Email us</a>
    </div>
  );
}

export default function Pricing({ prefill, title = false }: { prefill?: { name?: string; company?: string; phone?: string }; title?: boolean }) {
  const hello = `Hi, I'd like to know about Sankhya OS pricing${prefill?.company ? ` for ${prefill.company}` : ""}.`;
  const Heading = title ? "h1" : "h2";
  return (
    <div className="grid w-full items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-12 xl:grid-cols-[minmax(0,1fr)_minmax(0,500px)] xl:gap-24">
      <div>
        <p className="text-[0.9rem] font-medium text-accent">Pricing</p>
        <Heading className="display mt-3 max-w-[15ch] text-[2.5rem] font-semibold sm:text-[3.3rem] lg:text-[3rem] xl:text-[3.7rem]">One yearly price, quoted for your stone business</Heading>
        <p className="mt-5 max-w-[50ch] text-[1.05rem] leading-relaxed text-ink-2 lg:text-[1.02rem] xl:text-[1.12rem]">
          Tell us which firms you run, your quarry, unit or depot, and how many people will use it. The quote covers setup: opening stock, old records from Excel or Tally, and training at your unit.
        </p>

        <div className="mt-7 border-t border-surface-2 pt-5 xl:mt-8 xl:pt-6">
          <p className="text-[0.86rem] font-medium text-ink">Every plan includes</p>
          <ul className="mt-3.5 grid gap-x-6 gap-y-2.5 text-[0.93rem] text-ink-2 sm:grid-cols-2">
            {ALL.map((x) => <li key={x} className="flex gap-2.5"><Check size={16} className="mt-[3px] shrink-0 text-accent" />{x}</li>)}
          </ul>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1 xl:mt-8">
          <a href={waLink(hello)} target="_blank" rel="noreferrer" className="btn btn-quiet"><MessageCircle size={16} />WhatsApp us</a>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.92rem] text-ink-2">
            {CALL_PHONES.map((p) => (
              <a key={p.whatsapp} href={`tel:+${p.whatsapp}`} className="focusable inline-flex min-h-11 items-center gap-1.5 rounded-md underline-offset-4 transition-colors hover:text-ink hover:underline"><Phone size={15} /><span className="num">{p.phoneLabel}</span></a>
            ))}
            <a href={mailLink("Sankhya OS pricing", hello)} className="focusable inline-flex min-h-11 items-center gap-1.5 rounded-md underline-offset-4 transition-colors hover:text-ink hover:underline"><Mail size={15} />Email</a>
          </div>
        </div>
      </div>

      <QuoteForm prefill={prefill} compact />
    </div>
  );
}
