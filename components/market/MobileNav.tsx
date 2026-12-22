"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";

export default function MobileNav({ items }: { items: (readonly [string, string] | string[])[] }) {
  const [open, setOpen] = useState(false), path = usePathname();
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [open]);
  return (
    <div className="lg:hidden">
      <button type="button" aria-expanded={open} aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)} className="focusable grid size-10 place-items-center rounded-full bg-surface">{open ? <X size={19} /> : <Menu size={19} />}</button>
      {open && <nav aria-label="Menu" className="sheet-in absolute inset-x-4 top-[4.3rem] z-30 rounded-[20px] bg-surface p-3 shadow-2xl">{items.map(([h, l]) => <Link key={h} href={h} className="focusable block rounded-xl px-4 py-3.5 text-[1.1rem] font-medium active:bg-surface-2">{l}</Link>)}<div className="px-3 pb-1 pt-2 sm:hidden"><ThemeToggle /></div></nav>}
    </div>
  );
}
