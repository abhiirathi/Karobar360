"use client";
import { ExternalLink } from "lucide-react";

/** The company's own pages inside the marketplace: what it is, three tabs, and a way to see the result. */
export default function ManageShell({ company, tabs, on, onTab, fresh, page, firm, firms, saving, children }: { firm?: string; firms: { id: string; name: string }[]; company: string; tabs: { sub: string; label: string }[]; on: string; onTab: (t: string) => void; fresh: number; page: string; saving: boolean; children: React.ReactNode }) {
  return (
    <div className="mk-wrap pb-10 pt-5 sm:pt-7">
      <div className="flex flex-wrap items-center gap-3"><h1 className="cond text-[2.4rem] sm:text-[3rem]" translate="no">{company}</h1>{saving && <span className="text-sm text-ink-3">Saving…</span>}<div className="flex flex-wrap items-center gap-2 sm:ml-auto">{firms.length > 1 && <label><span className="sr-only">Firm</span><select className="field !w-auto !rounded-full !bg-surface !py-2" value={firm} onChange={(e) => { window.location.href = `/marketplace/manage?firm=${encodeURIComponent(e.target.value)}${on !== "page" ? `&t=${on}` : ""}`; }}>{firms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}<a href={page} className="btn btn-primary"><ExternalLink size={15} />See my page</a></div></div>
      <nav aria-label="My company" className="no-bar mb-6 mt-5 flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-surface p-1">{tabs.map((t) => <button key={t.sub} type="button" aria-current={on === t.sub ? "page" : undefined} onClick={() => onTab(t.sub)} className={`focusable flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-[0.95rem] font-medium ${on === t.sub ? "bg-accent text-accent-ink" : "text-ink-2 hover:text-ink"}`}>{t.label}{t.sub === "leads" && fresh > 0 && <span className={`num grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[0.72rem] font-semibold ${on === t.sub ? "bg-accent-ink text-accent" : "bg-accent text-accent-ink"}`}>{fresh}</span>}</button>)}</nav>
      {children}
    </div>
  );
}
