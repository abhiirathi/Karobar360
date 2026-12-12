"use client";
import { Check, Mail, MessageCircle, Phone } from "lucide-react";
import QuoteForm from "@/components/QuoteForm";
import { PACKS, type Pack } from "@/lib/license";
import { SALES, mailLink, waLink } from "@/lib/contact";

// Three packages, priced per year by how many firms and types of business (mine, manufacturing, distribution).
// Limits come from PACKS in lib/license.ts, the same rules the app enforces. Used in the app, on /pricing and on the home page.
const PACK_LINES: Record<Pack, string[]> = {
  silver: ["Up to 2 firms", "All of one type, e.g. 2 distribution units"],
  gold: ["Up to 4 firms", "Any 2 types, e.g. a mine and 3 distribution units"],
  platinum: ["Unlimited firms", "All types: mine, manufacturing and distribution"],
};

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
      <a href={`tel:+${SALES.whatsapp}`} className="btn btn-quiet"><Phone size={16} /><span className="num">{SALES.phoneLabel}</span></a>
      <a href={mailLink("Sankhya OS pricing", hello)} className="btn btn-quiet"><Mail size={16} />Email us</a>
    </div>
  );
}

export default function Pricing({ prefill, title = false }: { prefill?: { name?: string; company?: string; phone?: string }; title?: boolean }) {
  return (
    <div className="max-w-[1180px]">
      {title ? <h1 className="display text-[3rem] font-semibold leading-none sm:text-[4.4rem]">Pricing</h1> : <h2 className="display text-[2.6rem] font-semibold leading-none sm:text-[3.6rem]">Pricing</h2>}
      <p className="mt-5 max-w-[52ch] text-[1.12rem] leading-relaxed text-ink-2 sm:text-[1.22rem]">Three packages, by how many firms you run and which types of business they are. Every package has every feature.</p>

      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {(["silver", "gold", "platinum"] as Pack[]).map((k) => (
          <div key={k} className="flex flex-col rounded-3xl bg-surface p-7 shadow-[0_1px_0_rgba(0,0,0,0.04)]">
            <div className="text-[0.86rem] font-semibold uppercase tracking-[0.08em] text-ink-3">{PACKS[k].label}</div>
            <div className="mt-4 flex items-baseline gap-1.5">
              <span className="num display text-[2.5rem] font-semibold leading-none">₹{PACKS[k].price.toLocaleString("en-IN")}</span>
              <span className="text-[0.92rem] text-ink-3">/ year</span>
            </div>
            <ul className="mt-6 space-y-2.5 text-[0.95rem]">
              {PACK_LINES[k].map((x) => <li key={x} className="flex gap-2"><Check size={16} className="mt-1 shrink-0 text-accent" />{x}</li>)}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-4 text-[0.86rem] text-ink-3">Each firm is one mine, manufacturing unit or distribution unit.</p>

      <div className="mt-16 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] lg:gap-16">
        <div className="lg:pt-6">
          <h2 className="text-[1.6rem] font-semibold leading-tight">Not sure which package fits?</h2>
          <p className="mt-3 max-w-[46ch] text-[1.02rem] leading-relaxed text-ink-2">Tell us about your firms and we will suggest one, and help with opening stock, old records from Excel or Tally, and training at your unit.</p>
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
