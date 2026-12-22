"use client";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import Brand from "./Brand";

/** Around the company's pages: the marketplace's own bar and three tabs, nothing of the SankhyaOS workspace. */
export default function ManageShell({ company, tabs, on, onTab, fresh, page, saving, children }: { company: string; tabs: { sub: string; label: string }[]; on: string; onTab: (t: string) => void; fresh: number; page: string; saving: boolean; children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-surface-3 bg-surface">
        <div className="mk-wrap flex h-16 items-center gap-4"><Brand /><span className="ml-auto hidden truncate text-[0.95rem] text-ink-2 sm:block" translate="no">{company}</span>
          <Link href={page || "/marketplace"} className="btn btn-quiet max-sm:ml-auto"><ExternalLink size={15} />{page ? "See my page" : "See the market"}</Link></div>
        <nav aria-label="My factory" className="mk-wrap flex gap-7 overflow-x-auto">{tabs.map((t) => <button key={t.sub} type="button" aria-current={on === t.sub ? "page" : undefined} onClick={() => onTab(t.sub)} className={`focusable flex h-12 shrink-0 items-center gap-2 border-b-2 text-[0.98rem] ${on === t.sub ? "border-accent font-semibold" : "border-transparent text-ink-2 hover:text-ink"}`}>{t.label}{t.sub === "leads" && fresh > 0 && <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[0.72rem] font-semibold text-accent-ink">{fresh}</span>}</button>)}</nav>
      </header>
      <main className="mk-wrap pb-24 pt-8"><div className="mb-6 flex items-center gap-3"><h1 className="mk-h2">{tabs.find((t) => t.sub === on)?.label}</h1>{saving && <span className="text-sm text-ink-3">Saving…</span>}</div>{children}</main>
    </div>
  );
}
