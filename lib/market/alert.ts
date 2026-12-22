// What a company is told the moment a buyer writes, on WhatsApp and on the device. Short enough to read on a lock screen.
import { waNumber, type WaLang } from "@/lib/stone/whatsapp";
import type { Lead, MarketSettings } from "./types";

export type LeadAlert = { company: string; buyer: string; wants: string; phone: string; lang?: WaLang };
const WANT = {
  en: { price: "wants the best price", visit: "wants to visit", sample: "wants a sample piece", hold: "wants slabs held", callback: "wants a call back", need: "needs stone" },
  hi: { price: "सबसे अच्छा भाव चाहिए", visit: "देखने आना चाहते हैं", sample: "सैंपल चाहिए", hold: "स्लैब रोककर रखवाना चाहते हैं", callback: "कॉल बैक चाहिए", need: "पत्थर चाहिए" },
};

export function leadAlert(company: string, l: Pick<Lead, "name" | "phone" | "city" | "role" | "kind" | "want" | "items" | "need" | "message">, lang: WaLang = "en"): LeadAlert {
  const w = WANT[lang], hi = lang === "hi";
  const stone = l.items.slice(0, 3).map((i) => `${i.name}${i.code ? ` ${i.code}` : ""}${i.slabs ? (hi ? `, ${i.slabs} स्लैब` : `, ${i.slabs} slab${i.slabs === 1 ? "" : "s"}`) : ""}${i.sqft ? `, ${Math.round(i.sqft)} sq ft` : ""}`).join("; ") + (l.items.length > 3 ? ` +${l.items.length - 3}` : "");
  const need = l.need ? [l.need.stone, l.need.use, l.need.area ? `${l.need.area} sq ft` : "", l.need.by].filter(Boolean).join(", ") : "";
  // The visit's day is in the first line of the message (components/market/Enquire.tsx).
  const note = l.message.split("\n")[0].slice(0, 160);
  return { company, buyer: [l.name, l.role, l.city].filter(Boolean).join(", "), wants: [l.kind === "need" ? w.need : w[l.want as keyof typeof w] ?? w.price, stone || need, note].filter(Boolean).join(". "), phone: l.phone, lang };
}

/** Where alerts go: the numbers typed for them (up to three), else the page's own WhatsApp or phone. None when switched off. */
export function alertNumbers(m: MarketSettings, phone?: string): string[] {
  if (m.alert === false) return [];
  const typed = (m.alertTo ?? "").split(/[,;\n]+/).map(waNumber).filter(Boolean);
  const own = waNumber(m.whatsapp) || waNumber(m.phone) || waNumber(phone);
  return [...new Set(typed.length ? typed : own ? [own] : [])].slice(0, 3);
}
