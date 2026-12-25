"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bookmark, Box, Layers, MapPinned, Menu, Quote, Radio, Ruler, Search, Store, X } from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import Brand from "./Brand";
import { useSaved } from "./saved";

const NAV = [
  { h: "/marketplace", l: "Today", i: Radio, tab: true }, { h: "/marketplace/stones", l: "Slabs", i: Layers, tab: true }, { h: "/marketplace/blocks", l: "Blocks", i: Box }, { h: "/marketplace/companies", l: "Yards", i: MapPinned, tab: true },
  { h: "/marketplace/planner", l: "Project planner", s: "Planner", i: Ruler, tab: true }, { h: "/marketplace/saved", l: "My board", s: "Board", i: Bookmark, tab: true }, { h: "/marketplace/requirement", l: "Get quotes", i: Quote },
];

/** The marketplace's menu: a rail like the dashboard's on a computer, a top bar and tabs on a phone. */
export default function Rail({ company }: { company: boolean }) {
  const path = usePathname(), [open, setOpen] = useState(false), { keys } = useSaved();
  const on = (h: string) => (h === "/marketplace" ? path === h : path.startsWith(h));
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [open]);
  const links = NAV.map((n) => (
    <Link key={n.h} href={n.h} aria-current={on(n.h) ? "page" : undefined} className="focusable flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[0.95rem] font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink">
      <n.i size={18} strokeWidth={1.9} className="shrink-0" />{n.l}{n.h.endsWith("saved") && keys.length > 0 && <span className="num ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[0.72rem] font-semibold text-accent-ink">{keys.length}</span>}
    </Link>
  ));
  const sell = (
    <Link href={company ? "/marketplace/manage" : "/marketplace/sell"} className="nav-market focusable flex items-center gap-2.5 rounded-xl px-3 py-3.5 text-[0.95rem]">
      <Store size={18} className="shrink-0" /><span className="font-medium">{company ? "My company" : "Sell your stock"}<span className="block text-[0.78rem] font-normal opacity-85">{company ? "Page, prices, enquiries" : "List it from SankhyaOS"}</span></span>
    </Link>
  );
  return (
    <>
      <aside className="mk-rail sticky top-0 hidden h-screen flex-col overflow-y-auto border-r border-surface-2 bg-surface/60 px-3.5 pb-5 pt-5 lg:flex">
        <div className="px-1.5"><Brand /></div>
        <form action="/marketplace/stones" role="search" className="relative mt-6"><label><span className="sr-only">Search stones</span><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" /><input name="q" type="search" className="field !py-2.5 !pl-9 text-[0.92rem]" placeholder="Stone, city or lot no." /></label></form>
        <nav aria-label="Marketplace" className="mt-4 space-y-1">{links}</nav>
        <div className="mt-4">{sell}</div>
        <div className="mt-auto flex items-center gap-3 px-1.5 pt-6 text-[0.85rem] text-ink-3"><ThemeToggle /><Link href="/contact" className="hover:text-ink">Help</Link><Link href="/" className="hover:text-ink">About SankhyaOS</Link></div>
      </aside>
      <header className="mk-rail sticky top-0 z-40 flex h-16 items-center gap-2 border-b border-surface-2 bg-surface px-4 lg:hidden">
        <Brand /><button type="button" aria-expanded={open} aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)} className="focusable ml-auto grid size-11 place-items-center rounded-full bg-surface-2">{open ? <X size={20} /> : <Menu size={20} />}</button>
        {open && <div className="sheet-in absolute inset-x-3 top-[4.4rem] space-y-1 rounded-2xl bg-surface p-3 shadow-2xl">{links}<div className="pt-2">{sell}</div><div className="px-2 pt-2"><ThemeToggle /></div></div>}
      </header>
      <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-surface-2 bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">{NAV.filter((n) => n.tab).map((n) => <Link key={n.h} href={n.h} aria-current={on(n.h) ? "page" : undefined} className={`focusable flex h-[3.9rem] flex-1 flex-col items-center justify-center gap-1 text-[0.74rem] ${on(n.h) ? "font-semibold text-accent" : "text-ink-2"}`}><n.i size={20} strokeWidth={on(n.h) ? 2.2 : 1.8} />{n.s ?? n.l}</Link>)}</nav>
    </>
  );
}
