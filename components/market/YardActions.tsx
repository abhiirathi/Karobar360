"use client";
import { useEffect, useState } from "react";
import { Check, Link2, Phone, Share2 } from "lucide-react";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import type { Yard } from "@/lib/market/types";
import Enquire, { hit, waHref, waText } from "./Enquire";

/** Contact and share buttons of a company's page. The phone number shows when asked for, so scrapers don't collect it. */
export default function YardActions({ y }: { y: Yard }) {
  const [open, setOpen] = useState(false), [num, setNum] = useState(false), [copied, setCopied] = useState(false);
  useEffect(() => { hit(y.slug, "v"); }, [y.slug]);
  const seller = { yard: y.slug, company: y.name, whatsapp: y.whatsapp, sample: y.sample };
  const share = async () => {
    const url = window.location.origin + window.location.pathname, text = `${y.name}: marble and stone in stock now`;
    try { if (navigator.share && window.matchMedia("(pointer: coarse)").matches) { await navigator.share({ title: y.name, text, url }); return; } } catch { return; }
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2200); } catch {}
  };
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>Send an enquiry</button>
      {y.whatsapp && <a className="btn btn-quiet" target="_blank" rel="noreferrer" href={waHref(y.whatsapp, waText(seller, [], "Please share what you have."))} onClick={() => hit(y.slug, "w")}><WhatsAppIcon size={17} />WhatsApp</a>}
      {y.phone && (num ? <a className="btn btn-quiet num" href={`tel:${y.phone.replace(/[^\d+]/g, "")}`}><Phone size={16} />{y.phone}</a> : <button type="button" className="btn btn-quiet" onClick={() => { setNum(true); hit(y.slug, "w"); }}><Phone size={16} />Show number</button>)}
      <button type="button" className="btn btn-quiet" onClick={share}>{copied ? <><Check size={16} />Link copied</> : <><Share2 size={16} className="sm:hidden" /><Link2 size={16} className="max-sm:hidden" />Share page</>}</button>
      <Enquire open={open} onClose={() => setOpen(false)} items={[]} seller={seller} want="callback" />
    </div>
  );
}
