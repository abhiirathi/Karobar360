"use client";
import { Check, Mail, MessageCircle, Phone } from "lucide-react";
import QuoteForm from "@/components/QuoteForm";
import { SALES, CALL_PHONES, mailLink, waLink } from "@/lib/contact";

// Pricing section: no packages or prices are shown publicly; customers contact us for a quote.
// Used in the app, on /pricing and on the home page.

const ALL = [
  "Works on phone and computer, as a website or an installed app",
  "Trace any block from quarry to invoice",
  "GST invoices, e-invoice and e-way bill files",
  "QR labels for every block",
  "Team logins by email, each seeing only their part",
  "Download a backup of your data any time",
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
  return (
    <div className="max-w-[1180px]">
      {title ? <h1 className="display text-[3rem] font-semibold leading-none sm:text-[4.4rem]">Pricing</h1> : <h2 className="display text-[2.6rem] font-semibold leading-none sm:text-[3.6rem]">Pricing</h2>}
      <p className="mt-5 max-w-[52ch] text-[1.12rem] leading-relaxed text-ink-2 sm:text-[1.22rem]">Contact us for pricing.</p>

      <div className="mt-10 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] lg:gap-16">
        <div className="lg:pt-6">
          <h2 className="text-[1.6rem] font-semibold leading-tight">Get a quote</h2>
          <p className="mt-3 max-w-[46ch] text-[1.02rem] leading-relaxed text-ink-2">Tell us about your firms and we will send you a price, and help with opening stock, old records from Excel or Tally, and training at your unit.</p>
          <div className="mt-7">
            <div className="mb-3 text-[0.86rem] text-ink-3">Prefer to talk now?</div>
            <ContactButtons company={prefill?.company} />
          </div>
        </div>
        <QuoteForm prefill={prefill} />
      </div>

      <div className="mt-14">
        <h2 className="font-semibold">Always included</h2>
        <ul className="mt-3 grid gap-2 text-[0.92rem] text-ink-2 sm:grid-cols-2 lg:grid-cols-3">{ALL.map((x) => <li key={x} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-accent" />{x}</li>)}</ul>
      </div>
    </div>
  );
}
