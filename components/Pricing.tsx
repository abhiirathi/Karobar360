"use client";
import { Check, Mail, MessageCircle, Phone } from "lucide-react";
import QuoteForm from "@/components/QuoteForm";
import { SALES, mailLink, waLink } from "@/lib/contact";

// No price list: every business is quoted after a short call. Used in the app, on /pricing and on the home page.
const SIZED_BY = [
  { title: "Your businesses", text: "Mine, manufacturing unit, distribution, or all three as one group." },
  { title: "Your team", text: "How many people sign in, and what each of them needs to see." },
  { title: "Your setup", text: "Opening stock, old records from Excel or Tally, and training at your unit." },
];

const ALL = [
  "Works on phone and computer, as a website or an installed app",
  "Trace any block from quarry to invoice",
  "GST invoices, e-invoice and e-way bill files",
  "QR labels for every block",
  "Team logins by email, each seeing only their part",
  "Download a backup of your data any time",
];

export function ContactButtons({ topic = "pricing", company }: { topic?: string; company?: string }) {
  const hello = `Hi, I'd like to know about Karobar360 ${topic}${company ? ` for ${company}` : ""}.`;
  return (
    <div className="flex flex-wrap gap-2">
      <a href={waLink(hello)} target="_blank" rel="noreferrer" className="btn btn-primary"><MessageCircle size={16} />WhatsApp us</a>
      <a href={`tel:+${SALES.whatsapp}`} className="btn btn-quiet"><Phone size={16} /><span className="num">{SALES.phoneLabel}</span></a>
      <a href={mailLink("Karobar360 pricing", hello)} className="btn btn-quiet"><Mail size={16} />Email us</a>
    </div>
  );
}

export default function Pricing({ prefill, title = false }: { prefill?: { name?: string; company?: string; phone?: string }; title?: boolean }) {
  return (
    <div className="max-w-[1180px]">
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] lg:gap-16">
        <div className="lg:pt-6">
          {title ? <h1 className="display text-[3rem] font-semibold leading-none sm:text-[4.4rem]">Pricing</h1> : <h2 className="display text-[2.6rem] font-semibold leading-none sm:text-[3.6rem]">Pricing</h2>}
          <p className="mt-5 max-w-[46ch] text-[1.12rem] leading-relaxed text-ink-2 sm:text-[1.22rem]">Pricing depends on your businesses, your team and the modules you use. Talk to us for a quote.</p>
          <ol className="mt-9 space-y-5">
            {SIZED_BY.map((x, i) => (
              <li key={x.title} className="flex gap-4">
                <span className="num grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-semibold text-accent">{i + 1}</span>
                <span><span className="block font-semibold">{x.title}</span><span className="block text-[0.92rem] text-ink-2">{x.text}</span></span>
              </li>
            ))}
          </ol>
          <div className="mt-9">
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
