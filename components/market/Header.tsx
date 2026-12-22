"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, Menu, Store, X } from "lucide-react";
import Brand from "./Brand";
import { useSaved } from "./saved";

const NAV = [["/marketplace/stones", "Explore stones"], ["/marketplace/companies", "Factories"], ["/marketplace/requirement", "Request a callback"], ["/marketplace/sell", "For factories"]] as const;

/** A floating bar. It lies over the photo on the home page and on plain ground elsewhere. */
export default function Header({ company }: { company: boolean }) {
  const path = usePathname(), [open, setOpen] = useState(false), { keys } = useSaved(), home = path === "/marketplace";
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [open]);
  const saved = <Link href="/marketplace/saved" className="focusable relative grid size-11 place-items-center rounded-full hover:bg-surface-2/70" aria-label={`Saved stones${keys.length ? `, ${keys.length}` : ""}`}><Heart size={20} fill={keys.length ? "var(--accent)" : "none"} stroke={keys.length ? "var(--accent)" : "currentColor"} />{keys.length > 0 && <span className="num absolute right-0.5 top-0.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-accent px-1 text-[0.68rem] font-semibold text-accent-ink">{keys.length}</span>}</Link>;
  return (
    <header className={`${home ? "absolute inset-x-0 top-0" : "relative"} z-30`}>
      <div className="mk-wrap pt-3 sm:pt-4">
        <div className={`mk-bar flex h-16 items-center gap-3 rounded-full pl-4 pr-2 sm:pl-6 ${home ? "mk-glass" : "border border-surface-3 bg-surface"}`}>
          <Brand />
          <nav aria-label="Main" className="mx-auto hidden items-center gap-8 text-[0.97rem] lg:flex">{NAV.map(([h, l]) => <Link key={h} href={h} aria-current={path.startsWith(h) ? "page" : undefined} className="focusable mk-nav rounded-md">{l}</Link>)}</nav>
          <div className="ml-auto flex items-center gap-1 lg:ml-0">
            {saved}
            {company && <Link href="/marketplace/manage" className="btn btn-primary !h-11 max-sm:hidden"><Store size={16} />My factory</Link>}
            <button type="button" aria-expanded={open} aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)} className="focusable grid size-11 place-items-center rounded-full hover:bg-surface-2/70 lg:hidden">{open ? <X size={21} /> : <Menu size={21} />}</button>
          </div>
        </div>
        {open && <nav aria-label="Menu" className="sheet-in absolute inset-x-4 top-[5.4rem] rounded-[22px] border border-surface-3 bg-surface p-2.5 shadow-2xl lg:hidden">{[...NAV, ...(company ? [["/marketplace/manage", "My factory"]] : [])].map(([h, l]) => <Link key={h} href={h} className="focusable block rounded-2xl px-4 py-3.5 text-[1.08rem] font-medium active:bg-surface-2">{l}</Link>)}</nav>}
      </div>
    </header>
  );
}
