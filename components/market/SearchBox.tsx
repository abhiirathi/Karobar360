import Link from "next/link";
import { Camera, Search } from "lucide-react";

export default function SearchBox() {
  return (
    <form action="/marketplace/stones" role="search" className="flex w-full items-center gap-1 rounded-[20px] bg-surface p-2 text-ink shadow-[0_24px_60px_-24px_rgba(30,15,5,0.65)]">
      <label className="relative min-w-0 flex-1"><span className="sr-only">Search stones</span><Search size={20} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" /><input name="q" type="search" className="h-13 w-full rounded-2xl bg-transparent pl-12 pr-2 text-[1.02rem] outline-none placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-accent" placeholder="Makrana white, black granite, a factory" /></label>
      <Link href="/marketplace/stones?photo=1" className="focusable flex h-13 shrink-0 items-center gap-2 rounded-2xl px-3 font-medium text-accent hover:bg-surface-2/60 sm:border-l sm:border-surface-3 sm:px-5"><Camera size={20} /><span className="max-sm:sr-only">Search by photo</span></Link>
      <button type="submit" className="focusable h-13 shrink-0 rounded-2xl bg-accent px-5 font-semibold text-accent-ink transition-transform active:scale-[0.98] sm:px-8"><span className="max-sm:sr-only">Search</span><Search size={20} className="sm:hidden" aria-hidden /></button>
    </form>
  );
}
