"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowLeft, ArrowUp, Check, ChevronDown, Plus, Search, X, Pencil } from "lucide-react";
import { moneyShown } from "@/lib/stone/calc";

/** True while the window matches. Only used inside the workspace, which is drawn in the browser after its data loads. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (done) => { const m = window.matchMedia(query); m.addEventListener("change", done); return () => m.removeEventListener("change", done); },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
/** The phone and small tablet layout: top bar, bottom tabs, fewer sections (components/stone/Phone.tsx). */
export const usePhone = () => useMedia("(max-width: 1023px)");
/** Too narrow for a table: rows show as cards. */
export const useNarrow = () => useMedia("(max-width: 767px)");

/** A panel that slides up from the bottom of a phone: menus, pickers and short lists of choices. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = was; };
  }, [onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="no-print fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="fade-in absolute inset-0 bg-black/40" aria-label="Close" onClick={onClose} />
      <div className="sheet-up relative max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-3xl bg-ground px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
        <div className="mb-3 flex items-center gap-3 px-1">
          <h2 className="text-[1.05rem] font-semibold tracking-tight">{title}</h2>
          <button type="button" onClick={onClose} className="focusable ml-auto grid h-9 w-9 place-items-center rounded-full bg-surface-2 text-ink-2" aria-label="Close"><X size={17} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** One choice in a Sheet: a tick marks the one in use. */
export function SheetOption({ on, label, sub, aside, onPick }: { on?: boolean; label: ReactNode; sub?: ReactNode; aside?: ReactNode; onPick: () => void }) {
  return (
    <button type="button" role="option" aria-selected={!!on} onClick={onPick} className={`focusable flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left ${on ? "font-medium text-accent" : ""}`}>
      <span className="min-w-0 flex-1"><span className="block">{label}</span>{sub && <span className="block truncate text-[0.8rem] font-normal text-ink-3">{sub}</span>}</span>
      {aside !== undefined && <span className="num text-[0.84rem] font-normal text-ink-3">{aside}</span>}
      {on && <Check size={17} className="shrink-0" />}
    </button>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "warn" | "neg" | "good" }) {
  const t = tone === "neg" ? "text-neg" : tone === "warn" ? "text-warn" : tone === "good" ? "text-accent" : "text-ink-3";
  return (
    <div className="min-w-0 rounded-2xl bg-surface px-3.5 py-2.5 lg:p-4">
      <div className="truncate text-[0.8rem] text-ink-2 lg:whitespace-normal lg:text-sm">{label}</div>
      <div className="num mt-0.5 text-[1.12rem] font-semibold leading-tight tracking-tight lg:mt-1.5 lg:text-[1.55rem]">{value}</div>
      {sub && <div className={`${tone === "neg" || tone === "warn" ? "" : "max-lg:hidden"} mt-0.5 truncate text-[0.76rem] lg:mt-1 lg:whitespace-normal lg:text-[0.8rem] ${t}`}>{sub}</div>}
    </div>
  );
}

/** Views of one page (Stock / Received and issued): one quiet segmented track, the open view raised. */
export function Seg<T extends string>({ tabs, value, onChange, tour }: { tabs: { key: T; label: string; count?: number }[]; value: T; onChange: (k: T) => void; /** The name the quick tour points at it by. */ tour?: string }) {
  return (
    <div className={`scroll-thin max-w-full overflow-x-auto ${tour ? "w-fit" : ""}`} data-tour={tour}>
      <div className="inline-flex gap-0.5 rounded-full bg-surface-2 p-1" role="tablist">
        {tabs.map((t) => {
          const on = value === t.key;
          return (
            <button key={t.key} role="tab" aria-selected={on} onClick={() => onChange(t.key)}
              className={`focusable shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[0.86rem] transition-colors ${on ? "bg-ground font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>
              {t.label}
              {t.count !== undefined && <span className={`num ml-1.5 text-[0.8rem] ${on ? "text-ink-3" : "opacity-70"}`}>{t.count}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A filter on a list (category, status, where): one compact button showing what is picked, opening a short menu.
 * The first option is the "show everything" one; picking anything else marks the button as filtered.
 */
export function Filter<T extends string>({ label, value, onChange, options, tour }: { label: string; value: T; onChange: (k: T) => void; options: { key: T; label: string; count?: number }[]; tour?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // On a phone the choices are a Sheet outside this box, which closes itself.
    const off = (e: MouseEvent) => { if (!window.matchMedia("(max-width: 1023px)").matches && !box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  const cur = options.find((o) => o.key === value) ?? options[0];
  const filtered = cur && options[0] && cur.key !== options[0].key;
  const phone = usePhone();
  return (
    <div ref={box} className="relative" data-tour={tour}>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className={`focusable inline-flex max-w-[16rem] items-center gap-1.5 rounded-full border px-3 py-1.5 text-[0.86rem] transition-colors ${filtered ? "border-accent bg-accent-soft text-ink" : "border-surface-3 bg-ground text-ink hover:border-ink-3"}`}>
        <span className="shrink-0 text-ink-3">{label}</span>
        <span className="truncate font-medium">{cur?.label}</span>
        {cur?.count !== undefined && <span className="num shrink-0 text-[0.8rem] text-ink-3">{cur.count}</span>}
        <ChevronDown size={14} className={`shrink-0 text-ink-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && phone && (
        <Sheet title={label} onClose={() => setOpen(false)}>
          <div role="listbox" aria-label={label} className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
            {options.map((o) => <SheetOption key={o.key} on={o.key === value} label={o.label} aside={o.count} onPick={() => { onChange(o.key); setOpen(false); }} />)}
          </div>
        </Sheet>
      )}
      {open && !phone && (
        <ul role="listbox" aria-label={label} className="absolute left-0 z-40 mt-1.5 max-h-80 min-w-[14rem] overflow-y-auto rounded-2xl border border-surface-2 bg-ground p-1 shadow-xl">
          {options.map((o) => {
            const on = o.key === value;
            return (
              <li key={o.key} role="option" aria-selected={on}>
                <button type="button" onClick={() => { onChange(o.key); setOpen(false); }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[0.88rem] transition-colors ${on ? "bg-accent-soft font-medium" : "hover:bg-surface-2"}`}>
                  <span className="min-w-0 flex-1">{o.label}</span>
                  {o.count !== undefined && <span className="num text-[0.8rem] text-ink-3">{o.count}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function Badge({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "good" | "warn" | "neg" | "info" }) {
  const c = {
    plain: "bg-surface-2 text-ink-2",
    good: "bg-accent-soft text-accent",
    warn: "bg-warn-soft text-warn",
    neg: "bg-neg-soft text-neg",
    info: "bg-surface-3 text-ink",
  }[tone];
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[0.75rem] font-medium ${c}`}>{children}</span>;
}

export type Col<T> = { key: string; label: string; render: (r: T) => ReactNode; sort?: (r: T) => number | string; align?: "right"; className?: string };

/**
 * A × at the end of each row of a table (owner / admin only: pass it only to them). Pressing it asks
 * "Do you want to delete …?" with Yes and No. `why` returns the reason an entry can't go yet (later entries
 * depend on it); then the box says so instead of offering Yes.
 */
export type RowDelete<T> = { name: (r: T) => string; why?: (r: T) => string | null | false; onYes: (r: T) => void };

/**
 * How a row reads as a card on a phone, by column key: the name on the left, the one figure that matters on the right,
 * up to three short facts under it, and the row's buttons. Columns not named here are left for the record itself.
 */
export type CardSpec = { title: string; side?: string; facts?: string[]; foot?: string | string[]; pick?: string };

function Cards<T extends { id: string }>({ rows, cols, card, onRow }: { rows: T[]; cols: Col<T>[]; card?: CardSpec; onRow?: (r: T) => void }) {
  const [limit, setLimit] = useState(PAGE);
  const named = cols.filter((c) => c.label);
  const title = named.find((c) => c.key === card?.title) ?? named[0];
  const side = card ? named.find((c) => c.key === card.side) : [...named].reverse().find((c) => c.align === "right" && c !== title);
  const facts = card ? (card.facts ?? []).map((k) => named.find((c) => c.key === k)).filter((c): c is Col<T> => !!c) : named.filter((c) => c !== title && c !== side).slice(0, 3);
  const foot = card ? cols.filter((c) => [card.foot].flat().includes(c.key)) : cols.filter((c) => !c.label).slice(0, 1);
  const pick = cols.find((c) => c.key === card?.pick);
  return (
    <>
      <ul className="divide-y divide-surface-2">
        {rows.slice(0, limit).map((r, i) => (
          <li key={r.id} data-tour={i === 0 ? "row" : undefined} onClick={onRow ? () => onRow(r) : undefined} className={`px-4 py-3 ${onRow ? "cursor-pointer active:bg-surface-2/60" : ""}`}>
            <div className="flex items-start gap-3">
              {pick && <div className="pt-0.5">{pick.render(r)}</div>}
              <div className="card-title min-w-0 flex-1 text-[0.95rem] font-medium">{title?.render(r)}</div>
              {side && <div className="card-side num max-w-[46%] shrink-0 text-right text-[0.95rem] font-semibold">{side.render(r)}</div>}
            </div>
            {facts.length > 0 && (
              <dl className="card-facts mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[0.82rem]">
                {facts.map((c) => <div key={c.key} className="flex min-w-0 max-w-full items-baseline gap-1.5"><dt className="shrink-0 text-ink-3">{c.label}</dt><dd className="min-w-0 truncate text-ink-2">{c.render(r)}</dd></div>)}
              </dl>
            )}
            {foot.length > 0 && <div className="card-foot mt-2.5 flex flex-wrap items-center gap-2">{foot.map((c) => <div key={c.key}>{c.render(r)}</div>)}</div>}
          </li>
        ))}
      </ul>
      {rows.length > limit && <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="w-full border-t border-surface-2 py-3.5 text-[0.9rem] font-medium text-accent">Show more <span className="num font-normal text-ink-3">{rows.length - limit}</span></button>}
    </>
  );
}
const PAGE = 15;

export function Table<T extends { id: string }>({ rows, cols, empty, onRow, search, initialSort, find, del, edit, canEdit, seen, card }: {
  rows: T[];
  cols: Col<T>[];
  empty: ReactNode;
  onRow?: (r: T) => void;
  search?: (r: T) => string;
  initialSort?: { key: string; dir: 1 | -1 };
  /** Always show the search box, with this hint (e.g. "Search block no., customer…"). Otherwise it shows past 6 rows. */
  find?: string;
  /** Adds a delete × to every row. Not on a phone, where it sits too close to the row itself. */
  del?: RowDelete<T>;
  /** Adds an Edit pencil to every row, just before the ×. Both stay in view when the table is wider than the screen. */
  edit?: (r: T) => void;
  /** Rows that may be edited, when not all. */
  canEdit?: (r: T) => boolean;
  /** Kept up to date with the rows on show (filtered, searched, sorted), so an export matches the screen. */
  seen?: { current: T[] };
  /** What a row shows as a card on a phone. */
  card?: CardSpec;
}) {
  const narrow = useNarrow();
  const [ask, setAsk] = useState<T | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(initialSort ?? null);
  const view = useMemo(() => {
    let v = rows;
    if (q && search) {
      const s = q.toLowerCase();
      v = v.filter((r) => search(r).toLowerCase().includes(s));
    }
    if (sort) {
      const c = cols.find((x) => x.key === sort.key);
      if (c?.sort) v = [...v].sort((a, b) => ((c.sort!(a) as number) > (c.sort!(b) as number) ? 1 : (c.sort!(a) as number) < (c.sort!(b) as number) ? -1 : 0) * sort.dir);
    }
    return v;
  }, [rows, q, sort, cols, search]);
  useEffect(() => { if (seen) seen.current = view; }, [seen, view]);
  // A row's own buttons (the last column, without a heading) sit with Edit and × in one cell that stays in view.
  const acts = !!(del || edit);
  const btns = acts && cols.length && !cols[cols.length - 1].label ? cols[cols.length - 1] : undefined;
  const data = btns ? cols.slice(0, -1) : cols;
  return (
    <div>
      {search && (rows.length > 6 || (!!find && rows.length > 0)) && (
        <label className="mb-3 flex items-center md:max-w-sm gap-2 rounded-xl bg-surface px-3 py-2 text-sm">
          <Search size={15} className="text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={find ?? "Search"} aria-label={find ?? "Search"} className="w-full bg-transparent outline-none placeholder:text-ink-3" />
        </label>
      )}
      <div className="scroll-thin relative overflow-x-auto rounded-2xl bg-surface">
        {narrow ? <Cards rows={view} cols={cols} card={card} onRow={onRow} /> : <table className="w-full min-w-[640px] text-left text-[0.88rem]">
          <thead>
            <tr className="text-[0.78rem] text-ink-3">
              {data.map((c) => (
                <th key={c.key} className={`whitespace-nowrap px-2 py-2.5 font-medium 2xl:px-3 first:pl-4 last:pr-4 2xl:first:pl-4 2xl:last:pr-4 ${c.align === "right" ? "text-right" : ""}`}>
                  {c.sort ? (
                    <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key ? ((-s.dir) as 1 | -1) : -1 }))}>
                      {c.label}
                      {sort?.key === c.key && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                    </button>
                  ) : c.label}
                </th>
              ))}
              {acts && <th className="sticky right-0 w-px bg-surface px-2 py-2.5 last:pr-3"><span className="sr-only">{edit && del ? "Edit and delete" : edit ? "Edit" : "Delete"}</span></th>}
            </tr>
          </thead>
          <tbody>
            {view.map((r, i) => (
              <tr key={r.id} data-tour={i === 0 ? "row" : undefined} onClick={onRow ? () => onRow(r) : undefined} className={`border-t border-surface-2 ${onRow ? "cursor-pointer transition-colors hover:bg-surface-2/60" : ""}`}>
                {data.map((c) => (
                  <td key={c.key} className={`px-2 py-2.5 align-top 2xl:px-3 first:pl-4 last:pr-4 2xl:first:pl-4 2xl:last:pr-4 ${c.align === "right" ? "num text-right" : ""} ${c.className ?? ""}`}>{c.render(r)}</td>
                ))}
                {acts && (
                  <td className="sticky right-0 w-px whitespace-nowrap bg-surface px-2 py-1.5 text-right align-top last:pr-3">
                    <div className="flex items-center justify-end gap-0.5">
                      {btns && <div className="mr-1">{btns.render(r)}</div>}
                    {edit && (!canEdit || canEdit(r)) && <button type="button" aria-label="Edit" title="Edit"
                      className="rounded-full p-1.5 text-ink-3 transition-colors hover:bg-accent-soft hover:text-accent focus-visible:bg-accent-soft focus-visible:text-accent"
                      onClick={(e) => { e.stopPropagation(); edit(r); }}><Pencil size={15} /></button>}
                    {del && <button type="button" aria-label={`Delete ${del.name(r)}`} title="Delete"
                      className="rounded-full p-1.5 text-ink-3 transition-colors hover:bg-neg-soft hover:text-neg focus-visible:bg-neg-soft focus-visible:text-neg"
                      onClick={(e) => { e.stopPropagation(); setAsk(r); }}><X size={15} /></button>}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>}
        {!view.length && <div className="px-4 py-10 text-center text-ink-3">{empty}</div>}
      </div>
      {del && ask && <AskDelete name={del.name(ask)} why={del.why?.(ask) || null} onYes={() => { const r = ask; setAsk(null); del.onYes(r); }} onNo={() => setAsk(null)} />}
    </div>
  );
}

/** Rewrites the ?t= part of the address without navigating, e.g. to drop a shortcut's ":new". */
export function setUrlTab(t: string) {
  const u = new URL(window.location.href);
  if (t) u.searchParams.set("t", t); else u.searchParams.delete("t");
  window.history.replaceState(null, "", u);
}

/** `page` shows the form in the main area instead of over it, so the sidebar stays in view. */
export function Drawer({ open, title, sub, onClose, children, footer, wide, page }: { open: boolean; title: string; sub?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; page?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open && page) window.scrollTo({ top: 0 });
  }, [open, page]);
  useEffect(() => {
    if (!open || page) return;
    // With one panel over another (a new factory from a block), Escape closes the top one only.
    const k = (e: KeyboardEvent) => { if (e.key !== "Escape") return; const all = document.querySelectorAll("[data-drawer]"); if (all[all.length - 1] === panel.current) onClose(); };
    const was = document.body.style.overflow;
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = was;
    };
  }, [open, onClose, page]);
  if (!open) return null;
  if (page) return (
    <section aria-label={title} className="enter" data-form-page="">
      <div className="form-head mb-4 flex items-center gap-3 lg:mb-5 lg:items-start">
        <button onClick={onClose} className="btn btn-quiet btn-sm !px-2 lg:mt-0.5" aria-label="Back"><ArrowLeft size={16} /></button>
        <div className="min-w-0">
          <h2 className="truncate text-[1.08rem] font-semibold tracking-tight lg:whitespace-normal lg:text-xl">{title}</h2>
          {sub && <p className="truncate text-[0.8rem] text-ink-2 lg:mt-0.5 lg:whitespace-normal lg:text-sm">{sub}</p>}
        </div>
      </div>
      <div className={wide ? "max-w-5xl" : "max-w-3xl"}>{children}</div>
      {footer && <div className="form-foot sticky bottom-0 z-10 mt-6 flex flex-wrap items-center gap-2 border-t border-surface-2 bg-ground pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">{footer}<FootKeys /></div>}
    </section>
  );
  // Rendered into <body>: a parent page's entrance animation (.enter) would otherwise make this "fixed" panel
  // as tall as the page instead of the window, so its lower fields could not be scrolled to (new supplier
  // from a purchase, and any panel opened from a full-page form).
  if (typeof document === "undefined") return null;
  return createPortal(
    <div ref={panel} data-drawer="" className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button className="fade-in absolute inset-0 bg-black/35" aria-label="Close" onClick={onClose} />
      <div className={`slidein relative flex h-full w-full flex-col bg-ground shadow-2xl ${wide ? "max-w-3xl" : "max-w-xl"}`}>
        <div className="flex items-start gap-3 px-4 pb-3 pt-4 sm:px-6 sm:pt-5">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
            {sub && <p className="mt-0.5 text-sm text-ink-2">{sub}</p>}
          </div>
          <button onClick={onClose} className="btn btn-quiet btn-sm ml-auto !px-2" aria-label="Close"><X size={16} /></button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto overscroll-contain px-4 pb-6 sm:px-6">{children}</div>
        {footer && <div className="form-foot flex flex-wrap items-center gap-2 border-t border-surface-2 bg-surface px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-6">{footer}<FootKeys /></div>}
      </div>
    </div>,
    document.body,
  );
}

/** `box` renders a plain box instead of a label, for pickers that are buttons themselves. */
/** A labelled field. A label ending in " *", or `req`, marks a field that must be filled before saving. */
export function F({ label, hint, children, span = 1, err, box, req, tour }: { label: string; hint?: ReactNode; children: ReactNode; span?: 1 | 2 | 3; err?: string; box?: boolean; req?: boolean; tour?: string }) {
  const s = span === 3 ? "sm:col-span-3" : span === 2 ? "sm:col-span-2" : "";
  const Tag = box ? "div" : "label";
  const must = req || label.endsWith(" *");
  const text = label.endsWith(" *") ? label.slice(0, -2) : label;
  return (
    <Tag data-tour={tour} className={`block ${s} ${err ? "field-err" : ""}`} {...(err ? { "data-err": "" } : {})}>
      <span className="mb-1 block text-[0.82rem] font-medium text-ink-2">{text}{must && <span className="ml-0.5 text-neg" aria-label="required">*</span>}</span>
      {children}
      {err ? <span className="mt-1 block text-[0.78rem] text-neg">{err}</span> : hint ? <span className="mt-1 block text-[0.78rem] text-ink-3">{hint}</span> : null}
    </Tag>
  );
}

export function Grid({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 }) {
  return <div className={`grid gap-3.5 ${cols === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>{children}</div>;
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <fieldset className="mt-6 first:mt-2">
      <div className="mb-3 flex items-center gap-2">
        <legend className="text-[0.95rem] font-semibold">{title}</legend>
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
      {children}
    </fieldset>
  );
}

export function TextIn({ value, onChange, placeholder, type = "text", upper, list }: { value: string; onChange: (v: string) => void; placeholder?: string; type?: string; upper?: boolean; list?: string }) {
  return <input className="field" type={type} value={value} list={list} placeholder={placeholder} onChange={(e) => onChange(upper ? e.target.value.toUpperCase() : e.target.value)} />;
}

/**
 * Keeps what can be part of a number: digits, one point and, where allowed, a minus in front.
 * Number boxes are plain text boxes on purpose. Browsers step a type="number" box up or down on the mouse wheel and the
 * arrow keys, so scrolling after typing 50 made it 47. A text box only ever holds what was typed. Do not change it back.
 */
export function numText(v: string, neg = false): string {
  const t = v.replace(/[^0-9.]/g, "");
  const p = t.indexOf(".");
  return (neg && v.trim().startsWith("-") ? "-" : "") + (p < 0 ? t : t.slice(0, p + 1) + t.slice(p + 1).replace(/\./g, ""));
}
const numBox = { type: "text", inputMode: "decimal", autoComplete: "off" } as const;

/** A number field. Negative numbers are refused unless `neg` (no weight, size, rate or amount here is below zero). */
export function NumIn({ value, onChange, placeholder, suffix, neg }: { value: number; onChange: (v: number) => void; placeholder?: string; suffix?: string; neg?: boolean }) {
  const [txt, setTxt] = useState(value ? String(value) : "");
  useEffect(() => {
    if ((Number(txt) || 0) !== value) setTxt(value ? String(value) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  if (suffix?.startsWith("₹") && !moneyShown()) return <div className="relative"><input className="field num pr-12" value="—" readOnly disabled aria-label="Hidden: valuations and prices are off in Settings" /><span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.8rem] text-ink-3">{suffix}</span></div>;
  return (
    <div className="relative">
      <input className={`field num ${suffix ? "pr-12" : ""}`} {...numBox} value={txt} placeholder={placeholder ?? "0"}
        onChange={(e) => { const v = numText(e.target.value, neg); setTxt(v); onChange(Number(v) || 0); }} />
      {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.8rem] text-ink-3">{suffix}</span>}
    </div>
  );
}

export function Sel({ value, onChange, options, placeholder }: { value: string; onChange: (v: string) => void; options: { v: string; l: string }[]; placeholder?: string }) {
  return (
    <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
    </select>
  );
}

/** Searchable picker for long lists (lots, blocks). Type to filter, arrow keys and Enter to choose. */
export function Pick({ onPick, options, placeholder, empty = "Nothing matches", align = "right", search = "Search…", onAdd, addLabel = "Add new", fit }: {
  /** Keeps to the width of its column, for narrow grids. */ fit?: boolean;
  onPick: (v: string) => void; options: { v: string; l: string; sub?: string; find?: string }[]; placeholder: string; empty?: string; align?: "left" | "right";
  /** Placeholder of the search box. */ search?: string;
  /** Shows an "add new" row under the list; gets what was typed in the search box. */ onAdd?: (q: string) => void; addLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return options.filter((o) => { const t = `${o.l} ${o.sub ?? ""} ${o.find ?? ""}`.toLowerCase(); return words.every((w) => t.includes(w)); });
  }, [q, options]);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  const choose = (v: string) => { onPick(v); setOpen(false); setQ(""); setHi(0); };
  return (
    <div ref={box} className={`relative ${fit ? "min-w-0" : "min-w-[220px]"}`}>
      <button type="button" className="field flex items-center justify-between gap-2 text-left" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="truncate text-ink-2">{placeholder}</span><ChevronDown size={15} className="shrink-0 text-ink-3" />
      </button>
      {open && (
        <div className={`absolute ${align === "left" ? "left-0" : "right-0"} z-50 mt-1 ${fit ? "w-full min-w-[260px]" : "w-[min(92vw,440px)]"} overflow-hidden rounded-2xl border border-surface-2 bg-ground shadow-xl`}>
          <label className="flex items-center gap-2 border-b border-surface-2 px-3 py-2.5">
            <Search size={15} className="text-ink-3" />
            <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }} placeholder={search} className="w-full bg-transparent text-[0.92rem] outline-none placeholder:text-ink-3"
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(shown.length - 1, h + 1)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
                else if (e.key === "Enter" && shown[hi]) { e.preventDefault(); choose(shown[hi].v); }
                else if (e.key === "Escape") setOpen(false);
              }} />
          </label>
          <ul role="listbox" className="scroll-thin max-h-72 overflow-y-auto py-1">
            {shown.map((o, i) => (
              <li key={o.v} role="option" aria-selected={i === hi}>
                <button type="button" onMouseEnter={() => setHi(i)} onClick={() => choose(o.v)} className={`w-full px-3 py-2 text-left text-[0.9rem] ${i === hi ? "bg-accent-soft" : ""}`}>
                  <span className="block font-medium">{o.l}</span>{o.sub && <span className="block text-[0.8rem] text-ink-3">{o.sub}</span>}
                </button>
              </li>
            ))}
            {!shown.length && <li className="px-3 py-4 text-center text-[0.88rem] text-ink-3">{empty}</li>}
          </ul>
          {onAdd && (
            <button type="button" onClick={() => { const t = q.trim(); setOpen(false); setQ(""); setHi(0); onAdd(t); }}
              className="flex w-full items-center gap-2 border-t border-surface-2 px-3 py-2.5 text-left text-[0.9rem] font-medium text-accent hover:bg-accent-soft">
              <Plus size={15} className="shrink-0" />{addLabel}{q.trim() ? <span className="truncate font-normal text-ink-2">“{q.trim()}”</span> : null}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Area({ value, onChange, placeholder, rows = 2 }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return <textarea className="field resize-y" rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface px-6 py-12 text-center">
      <div className="font-semibold">{title}</div>
      {children && <p className="mx-auto mt-1 max-w-[46ch] text-ink-2">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Note({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "warn" | "neg" | "good" }) {
  const c = tone === "warn" ? "bg-warn-soft" : tone === "neg" ? "bg-neg-soft" : tone === "good" ? "bg-accent-soft" : "bg-surface-2";
  return <div className={`rounded-xl px-3.5 py-2.5 text-[0.86rem] text-ink ${c}`}>{children}</div>;
}

/** Downscales a photo to keep localStorage small. */
export function readPhoto(file: File, max = 900): Promise<string> {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = rej;
    fr.onload = () => {
      const img = new Image();
      img.onerror = rej;
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL("image/jpeg", 0.72));
      };
      img.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  });
}

export function readFile(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = rej;
    fr.onload = () => res(String(fr.result));
    fr.readAsDataURL(file);
  });
}

// ─── Sizes in cm, inch or feet ───
// Sizes are always saved in cm. People enter and read them in the unit they work in; the choice is remembered on this device.

export type DimUnit = "cm" | "in" | "ft";
export const DIM_UNITS: Record<DimUnit, { label: string; cm: number }> = { cm: { label: "cm", cm: 1 }, in: { label: "inch", cm: 2.54 }, ft: { label: "feet", cm: 30.48 } };
const DIM_KEY = "k360-dim-unit";
const dimListeners = new Set<(u: DimUnit) => void>();
const roundTo = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;
export const cmTo = (cm: number, u: DimUnit) => roundTo(cm / DIM_UNITS[u].cm, u === "ft" ? 4 : 3); // fine enough that 75 1/8 inch comes back as typed
export const toCm = (v: number, u: DimUnit) => roundTo(v * DIM_UNITS[u].cm, 3);
/** A size in cm, written in the unit asked for: 305 cm → 120.08″ → 10.01 ft. */
export const dimText = (cm: number, u: DimUnit) => `${(u === "ft" ? roundTo(cm / 30.48, 2) : u === "in" ? roundTo(cm / 2.54, 1) : roundTo(cm, 1)).toLocaleString("en-IN")} ${u === "cm" ? "cm" : u === "in" ? "in" : "ft"}`;

/** A saved size in the unit picked: "116 × 75 × 50 inch". */
export const sizeText = (dims: number[], u: DimUnit) => `${sizeNums(dims, u)} ${DIM_UNITS[u].label}`;
export const sizeNums = (dims: number[], u: DimUnit) => dims.map((x) => {
  const v = x / DIM_UNITS[u].cm, e = Math.round(v * 8); // halves, quarters and eighths read as typed: 75.125, not 75.13
  return u !== "cm" && Math.abs(v * 8 - e) < 0.01 ? e / 8 : roundTo(v, 2);
}).join(" × ");

/** The size unit picked on this device, shared by every size field on screen. */
export function useDimUnit(): [DimUnit, (u: DimUnit) => void] {
  const [u, setU] = useState<DimUnit>("cm");
  useEffect(() => {
    try { const s = localStorage.getItem(DIM_KEY) as DimUnit | null; if (s && DIM_UNITS[s]) setU(s); } catch {}
    dimListeners.add(setU);
    return () => { dimListeners.delete(setU); };
  }, []);
  const set = (x: DimUnit) => { try { localStorage.setItem(DIM_KEY, x); } catch {} dimListeners.forEach((f) => f(x)); };
  return [u, set];
}

/** cm / inch / feet switch, shown beside a group of size fields. */
export function DimUnitPick({ unit, onChange }: { unit: DimUnit; onChange: (u: DimUnit) => void }) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Size unit">
      {(Object.keys(DIM_UNITS) as DimUnit[]).map((k) => (
        <button key={k} type="button" role="radio" aria-checked={unit === k} className="chip !px-2.5 !py-1 text-[0.78rem]" data-on={unit === k} onClick={() => onChange(k)}>{DIM_UNITS[k].label}</button>
      ))}
    </div>
  );
}

/** A size field. Takes and gives cm; shows and accepts the unit picked. */
export function DimIn({ value, onChange, unit, placeholder }: { value: number; onChange: (cm: number) => void; unit: DimUnit; placeholder?: string }) {
  const show = (cm: number) => (cm ? String(cmTo(cm, unit)) : "");
  const [txt, setTxt] = useState(show(value));
  const shown = useRef(unit);
  useEffect(() => {
    if (shown.current !== unit) { shown.current = unit; setTxt(show(value)); return; }
    if (Math.abs(toCm(Number(txt) || 0, unit) - value) > 0.01) setTxt(show(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, unit]);
  return (
    <div className="relative">
      <input className="field num pr-12" {...numBox} value={txt} placeholder={placeholder ?? "0"}
        onChange={(e) => { const v = numText(e.target.value); setTxt(v); onChange(toCm(Number(v) || 0, unit)); }} />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.8rem] text-ink-3">{unit === "in" ? "inch" : unit}</span>
    </div>
  );
}

/** Conversion scale under a group of sizes: each size in cm, inch and feet, and the factors. */
export function DimScale({ dims }: { dims: [string, number][] }) {
  const filled = dims.filter(([, v]) => v > 0);
  return (
    <div className="mt-2 rounded-xl bg-surface-2/70 px-3 py-2 text-[0.78rem] text-ink-2">
      {filled.length > 0 && (
        <div className="num flex flex-wrap gap-x-4 gap-y-0.5">
          {filled.map(([l, v]) => <span key={l}><span className="text-ink-3">{l}</span> {dimText(v, "cm")} = {dimText(v, "in")} = {dimText(v, "ft")}</span>)}
        </div>
      )}
      <div className="text-ink-3">1 ft = 12 in = 30.48 cm · 1 in = 2.54 cm · 1 m = 100 cm = 3.281 ft</div>
    </div>
  );
}

// ─── Charges per tonne ───
// Freight and loading are quoted per tonne in the trade. The field takes ₹/t and keeps the total from the weight,
// or a lump sum when the bill gives one. The choice is remembered on this device.

const PT_KEY = "k360-per-tonne";
const ptListeners = new Set<(v: boolean) => void>();
export function usePerTonne(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(true);
  useEffect(() => {
    try { const s = localStorage.getItem(PT_KEY); if (s) setV(s === "1"); } catch {}
    ptListeners.add(setV);
    return () => { ptListeners.delete(setV); };
  }, []);
  const set = (x: boolean) => { try { localStorage.setItem(PT_KEY, x ? "1" : "0"); } catch {} ptListeners.forEach((f) => f(x)); };
  return [v, set];
}

/** A charge entered per tonne or as a total. Always gives the total in ₹. */
export function PerTonIn({ value, onChange, tonnes, perTon, disabled }: { value: number; onChange: (total: number) => void; tonnes: number; perTon: boolean; disabled?: boolean }) {
  const rateOf = () => (tonnes > 0 ? Math.round((value / tonnes) * 100) / 100 : 0);
  const [rate, setRate] = useState(rateOf);
  // Weight changed: the total follows the rate per tonne.
  useEffect(() => {
    if (!perTon || disabled) return;
    const t = Math.round(rate * tonnes);
    if (rate && t !== Math.round(value)) onChange(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tonnes]);
  useEffect(() => { if (perTon) setRate(rateOf()); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [perTon]);
  if (disabled) return <div className="field num text-ink-3">—</div>;
  return perTon
    ? <NumIn value={rate} onChange={(r) => { setRate(r); onChange(Math.round(r * tonnes)); }} suffix="₹/t" />
    : <NumIn value={value} onChange={onChange} suffix="₹" />;
}

/** The hint under a per-tonne charge: the other way of reading it. */
export const perTonHint = (total: number, tonnes: number, perTon: boolean) =>
  !moneyShown() || (!total && !tonnes) ? undefined : perTon ? (tonnes ? `= ₹${Math.round(total).toLocaleString("en-IN")} for ${Math.round(tonnes * 100) / 100} t` : "Enter the weight first") : tonnes && total ? `= ₹${(Math.round((total / tonnes) * 100) / 100).toLocaleString("en-IN")} per tonne` : undefined;

/** ₹/t or lump-sum switch for a group of charges. */
export function PerTonPick({ perTon, onChange }: { perTon: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Enter charges">
      <button type="button" role="radio" aria-checked={perTon} className="chip !px-2.5 !py-1 text-[0.78rem]" data-on={perTon} onClick={() => onChange(true)}>₹ per tonne</button>
      <button type="button" role="radio" aria-checked={!perTon} className="chip !px-2.5 !py-1 text-[0.78rem]" data-on={!perTon} onClick={() => onChange(false)}>₹ total</button>
    </div>
  );
}

/**
 * Delete, for the owner / admin only. First press asks to confirm; the second deletes.
 * When `why` is set the entry cannot go yet: pressing shows the reason instead.
 */
export function DelButton({ label = "Delete", why, onYes, className = "ml-auto" }: { label?: string; why?: string | null | false; onYes: () => void; className?: string }) {
  const [step, setStep] = useState<"" | "ask" | "why">("");
  useEffect(() => { if (!step) return; const t = setTimeout(() => setStep(""), 6000); return () => clearTimeout(t); }, [step]);
  return (
    <span className={`inline-flex flex-wrap items-center gap-2 ${className}`}>
      {step === "why" && why && <span className="max-w-[22rem] text-[0.8rem] text-neg">{why}</span>}
      <button type="button" className={`btn btn-sm ${step === "ask" ? "btn-primary !bg-neg !text-white" : "btn-quiet !text-neg"}`}
        onClick={() => { if (why) return setStep("why"); if (step === "ask") { setStep(""); onYes(); } else setStep("ask"); }}>
        {step === "ask" ? "Press again to delete" : label}
      </button>
    </span>
  );
}

/** The question a row's × asks: "Do you want to delete …?" Yes / No; or, when the entry can't go yet, why. */
export function AskDelete({ name, why, onYes, onNo }: { name: string; why: string | null; onYes: () => void; onNo: () => void }) {
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    no.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onNo();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onNo]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="ask-del-title" aria-describedby="ask-del-text">
      <button className="fade-in absolute inset-0 bg-black/35" aria-label="Close" tabIndex={-1} onClick={onNo} />
      <div className="enter relative w-full max-w-sm rounded-[22px] bg-ground p-5 shadow-2xl">
        <h2 id="ask-del-title" className="text-[1.05rem] font-semibold tracking-tight">{why ? `${name.charAt(0).toUpperCase()}${name.slice(1)} can’t be deleted yet` : `Do you want to delete ${name}?`}</h2>
        <p id="ask-del-text" className={`mt-1.5 text-sm ${why ? "text-neg" : "text-ink-2"}`}>{why ?? "It is removed for good. This can’t be undone."}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {why
            ? <button ref={no} type="button" className="btn btn-primary" onClick={onNo}>OK</button>
            : <>
                <button ref={no} type="button" className="btn btn-quiet" onClick={onNo}>No</button>
                <button type="button" className="btn btn-primary !bg-neg !text-white" onClick={onYes}>Yes</button>
              </>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** On a computer, a form's footer reminds that Ctrl + S saves it. */
function FootKeys() {
  const ref = useRef<HTMLSpanElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const b = ref.current?.parentElement?.querySelector("button.btn-primary");
    setOn(!!b && !/receipt|payment|entry|print|share|whatsapp|send|download|pdf/i.test(b.textContent ?? ""));
  });
  return <span ref={ref} className={`ml-auto text-[0.78rem] text-ink-3 ${on ? "hidden lg:inline" : "hidden"}`}>Ctrl + S saves</span>;
}
