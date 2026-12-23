"use client";
import Link from "next/link";
import { useSelectedLayoutSegments } from "next/navigation";
import { Bookmark, Box, Info, Layers, LayoutGrid } from "lucide-react";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import ThemeToggle from "@/components/ThemeToggle";
import { at } from "@/lib/market/stones";
import type { Yard } from "@/lib/market/types";
import { Roll, useLiveMap } from "../live";
import { hit, waHref, waText } from "../Enquire";
import { useSaved } from "../saved";
import StockLink from "./StockLink";
import { useWhere } from "../where";

/** Lots, blocks and sq ft free on this page, following the live stock. */
export function useCounts(start: { lots: number; blocks: number; sqft: number }) {
  const { map } = useLiveMap();
  if (!map) return start;
  let lots = 0, blocks = 0, sqft = 0;
  for (const [q] of Object.values(map)) if (q === 0) blocks++; else { lots++; sqft += Math.max(0, q); }
  return { lots, blocks, sqft: Math.round(sqft) };
}

export const Logo = ({ y, className }: { y: Yard; className: string }) => (y.logo ? <img src={at(y.logo, 360)} alt="" className={`shrink-0 rounded-[10px] bg-white object-contain p-1 ${className}`} /> : <span aria-hidden className={`grid shrink-0 place-items-center rounded-[10px] bg-accent font-semibold text-accent-ink ${className}`}>{y.name.slice(0, 1)}</span>);

/** The top of a company's own site: its name, its stock, how to reach it. Tabs at the bottom on a phone. */
export default function StoreHead({ y }: { y: Yard }) {
  const n = useCounts(y), at0 = useSelectedLayoutSegments()[0] ?? "", { keys } = useSaved(), w = useWhere(), base = w.home || "/", board = `${w.home}/board`;
  const link = "focusable flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[0.94rem] font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink";
  const tab = "focusable flex h-[3.9rem] flex-1 flex-col items-center justify-center gap-1 text-[0.74rem] text-ink-2";
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-surface-2 bg-surface/95 backdrop-blur">
        <div className="mk-wrap flex h-16 items-center gap-3">
          <Link href={base} className="focusable flex min-w-0 items-center gap-3 rounded-lg" aria-label={`${y.name}, home`}><Logo y={y} className="size-10 text-[1.2rem]" /><span className="min-w-0 leading-tight"><span className="block truncate text-[1.08rem] font-semibold tracking-tight" translate="no">{y.name}</span>{y.city && <span className="block truncate text-[0.8rem] text-ink-3">{y.city}</span>}</span></Link>
          <nav aria-label={y.name} className="ml-auto hidden items-center gap-0.5 lg:flex">
            {n.lots > 0 && <StockLink f={{ kind: "slab" }} className={link}>Slabs <span className="num text-ink-3"><Roll n={n.lots} /></span></StockLink>}
            {n.blocks > 0 && <StockLink f={{ kind: "block" }} className={link}>Blocks <span className="num text-ink-3"><Roll n={n.blocks} /></span></StockLink>}
            <Link href={`${base}#about`} className={link}>About and contact</Link>
            <Link href={board} aria-current={at0 === "board" ? "page" : undefined} className={link}><Bookmark size={16} />My board{keys.length > 0 && <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[0.72rem] font-semibold text-accent-ink">{keys.length}</span>}</Link>
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-2">
            <span className="hidden sm:block"><ThemeToggle /></span>
            {y.whatsapp && <a className="btn btn-primary btn-sm" target="_blank" rel="noreferrer" href={waHref(y.whatsapp, waText({ yard: y.slug, company: y.name, whatsapp: y.whatsapp }, [], "Please share what you have."))} onClick={() => hit(y.slug, "w")}><WhatsAppIcon size={15} />WhatsApp</a>}
          </div>
        </div>
      </header>
      <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-surface-2 bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        <Link href={base} aria-current={at0 === "" ? "page" : undefined} className={tab}><LayoutGrid size={20} strokeWidth={1.8} />Home</Link>
        <StockLink f={{ kind: "slab" }} className={tab}><Layers size={20} strokeWidth={1.8} />Slabs</StockLink>
        {n.blocks > 0 && <StockLink f={{ kind: "block" }} className={tab}><Box size={20} strokeWidth={1.8} />Blocks</StockLink>}
        <Link href={board} aria-current={at0 === "board" ? "page" : undefined} className={tab}><Bookmark size={20} strokeWidth={1.8} />Board</Link>
        <Link href={`${base}#about`} className={tab}><Info size={20} strokeWidth={1.8} />Contact</Link>
      </nav>
    </>
  );
}
