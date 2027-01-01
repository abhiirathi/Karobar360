"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, Scissors, ChevronDown, ChevronRight, Compass, CreditCard, Ellipsis, LifeBuoy, LogOut, Mountain, PackagePlus, Plus, ReceiptText, Search as SearchIcon, Settings, ShoppingCart, UserCheck, UserCog, type LucideIcon } from "lucide-react";
import InstallApp from "@/components/InstallApp";
import ThemeToggle from "@/components/ThemeToggle";
import { jobOnly, jwOutOn } from "@/lib/stone/modules";
import { firmStage } from "@/lib/stone/flow";
import { canAddSlabs } from "./AddSlabs";
import { LangSwitch } from "./LangSwitch";
import { EmailUpdates } from "./Reminders";
import { WhatsAppUpdates } from "./WhatsApp";
import { withMenu, type Ctx, type NavChild, type NavItem, type View } from "./StoneApp";
import { openTour } from "./Tour";
import { Sheet, SheetOption } from "./ui";

/**
 * Sankhya OS on a phone: a slim bar on top (where you are, which firm, search, notifications), four tabs and a "+" at
 * the bottom, and everything else under More. Work done at a desk stays off the phone's menus; a link to it still opens.
 */
export const PHONE_OFF: string[] = ["tally", "trolley", "services", "pricing", "inventory:cutplan", "unit:efficiency", "parties:quality", "parties:godown", "parties:jobworker", "parties:mine", "settings:menu", "settings:production"];
export const phoneMenu = (nav: NavItem[]) => withMenu(nav, PHONE_OFF).filter((n) => n.show);

/** Short names that fit a tab. */
const SHORT: Partial<Record<View, string>> = { overview: "Home", unit: "Unit" };
const shortLabel = (n: NavItem) => SHORT[n.key] ?? n.label;
/** "Customers (receivable)" reads as "Customers" on a tab. */
const shortKid = (c: NavChild) => c.label.replace(/ \(.*\)$/, "");

/** The three sections beside Home that this person, in this firm, opens most. */
function tabsFor(ctx: Ctx, nav: NavItem[]): NavItem[] {
  const stage = ctx.firm ? firmStage(ctx.firm) : null;
  const order: View[] = stage === 1 || jobOnly(ctx.mods) ? ["overview", "inventory", "unit", "sales", "stores", "labour", "ledgers"] : ["overview", "inventory", "sales", "purchases", "unit", "jobout", "stores", "labour", "ledgers"];
  return order.map((k) => nav.find((n) => n.key === k)).filter((n): n is NavItem => !!n).slice(0, 3);
}

type Quick = { label: string; icon: LucideIcon; go: [View, string] };
/** What can be entered standing in the yard, limited to what this person may change: the open section's entries first, six at most. */
function quickFor(ctx: Ctx, nav: NavItem[], shown: View): Quick[] {
  const M = ctx.mods;
  const has = (k: View) => nav.some((n) => n.key === k);
  const buyBlocks = ctx.edit("blocks") && !jobOnly(M) && (M.buyBlocks || M.imports || M.processing || jwOutOn(M));
  const buySlabs = ctx.edit("stock") && !jobOnly(M) && (M.trading || M.depot);
  const all = ([
    has("sales") && ctx.edit("sales") && { label: "New sale", icon: ReceiptText, go: ["sales", "new"] },
    has("purchases") && (buyBlocks || buySlabs) && { label: "New purchase", icon: ShoppingCart, go: ["purchases", buyBlocks ? "domestic:new" : "slabs:new"] },
    has("inventory") && M.quarry && ctx.edit("quarry") && { label: "Block extracted", icon: Mountain, go: ["inventory", "blocks:own"] },
    has("inventory") && canAddSlabs(ctx) && !jobOnly(M) && { label: "Create new slab", icon: PackagePlus, go: ["inventory", "slabs:add"] },
    has("stores") && ctx.edit("stores") && { label: "Issue from stores", icon: ArrowUpFromLine, go: ["stores", "issue"] },
    has("labour") && ctx.edit("labour") && { label: "Mark attendance", icon: UserCheck, go: ["labour", "today"] },
    has("stores") && ctx.edit("stores") && { label: "Received in stores", icon: ArrowDownToLine, go: ["stores", "receive"] },
    has("unit") && !!M.jobwork && ctx.edit("jobwork") && { label: "New job order", icon: Scissors, go: ["unit", "jobwork:new"] },
  ] as (Quick | false)[]).filter((q): q is Quick => !!q);
  return [...all.filter((q) => q.go[0] === shown), ...all.filter((q) => q.go[0] !== shown)].slice(0, 6);
}

export type FirmItem = { id: string | null; name: string; sub: string };

/** Top bar: the open section, the firm under it (tap to switch), search and the bell. */
export function PhoneTop({ title, company, firms, current, onFirm, tools, saving, search }: {
  title: string; company: string; firms: FirmItem[]; current: string | null; onFirm: (id: string | null) => void; tools: ReactNode; saving?: boolean;
  /** The search box, given what to do once something is opened. */ search: (done: () => void) => ReactNode;
}) {
  const [pick, setPick] = useState(false);
  const [find, setFind] = useState(false);
  const cur = firms.find((f) => f.id === current) ?? firms[0];
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => { if (find) bar.current?.querySelector("input")?.focus(); }, [find]);
  return (
    <header className="phone-top no-print sticky top-0 z-30 border-b border-surface-3/60 bg-ground/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      {find ? (
        <div ref={bar} className="flex h-14 items-center gap-2 px-4">
          <div className="min-w-0 flex-1">{search(() => setFind(false))}</div>
          <button type="button" className="focusable h-11 shrink-0 px-1 text-[0.92rem] font-medium text-accent" onClick={() => setFind(false)}>Cancel</button>
        </div>
      ) : (
        <div className="flex h-14 items-center gap-2 px-4">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[1.08rem] font-semibold leading-tight tracking-tight">{title}</h1>
            {firms.length > 1 ? (
              <button data-tour="firms" type="button" aria-haspopup="listbox" aria-label={`Switch firm, ${cur.name}`} onClick={() => setPick(true)} className="focusable -my-1 flex max-w-full items-center gap-1 py-1 text-[0.8rem] text-ink-2">
                <span className="truncate">{cur.name}</span><ChevronDown size={13} className="shrink-0 text-ink-3" />
              </button>
            ) : <div className="truncate text-[0.8rem] text-ink-3">{company}</div>}
          </div>
          {saving && <span className="shrink-0 text-[0.78rem] text-ink-3">Saving…</span>}
          <button type="button" aria-label="Search" onClick={() => setFind(true)} className="focusable grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-2"><SearchIcon size={20} strokeWidth={1.9} /></button>
          {tools}
        </div>
      )}
      {pick && (
        <Sheet title="Switch firm" onClose={() => setPick(false)}>
          <div role="listbox" aria-label="Switch firm" className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
            {firms.map((f) => <SheetOption key={f.id ?? "all"} on={f.id === cur.id} label={f.name} sub={f.sub} onPick={() => { setPick(false); if (f.id !== cur.id) onFirm(f.id); }} />)}
          </div>
        </Sheet>
      )}
    </header>
  );
}

/** The pages of the open section (Blocks, Slabs, Gallery…), under the top bar. */
export function PageTabs({ item, kids, on, onPick }: { item: NavItem; kids: NavChild[]; on: string; onPick: (sub: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = row.current, b = r?.querySelector<HTMLElement>("[aria-current]");
    if (r && b) r.scrollLeft = b.offsetLeft - (r.clientWidth - b.offsetWidth) / 2;
  }, [on, item.key]);
  if (kids.length < 2) return null;
  return (
    <div ref={row} className="page-tabs no-print no-bar relative -mx-4 mb-4 flex gap-5 overflow-x-auto border-b border-surface-3/60 px-4">
      {kids.map((c) => (
        <button key={c.sub} type="button" aria-current={c.sub === on ? "page" : undefined} onClick={() => onPick(c.sub)}
          className={`focusable -mb-px h-11 shrink-0 whitespace-nowrap border-b-2 text-[0.92rem] ${c.sub === on ? "border-accent font-semibold text-ink" : "border-transparent text-ink-2"}`}>{shortKid(c)}</button>
      ))}
    </div>
  );
}

/** Bottom bar: Home and the sections used most, "+" for a new entry, and More for the rest. */
export function PhoneTabs({ ctx, nav, shown, onPlan, onSignOut }: { ctx: Ctx; nav: NavItem[]; shown: View; onPlan?: () => void; onSignOut?: () => void }) {
  const [open, setOpen] = useState<"new" | "more" | null>(null);
  const menu = phoneMenu(nav);
  const tabs = tabsFor(ctx, menu);
  const quick = quickFor(ctx, menu, shown);
  const rest = menu.filter((n) => !tabs.includes(n) && !["settings", "team", "help"].includes(n.key));
  const row = (k: View) => menu.some((n) => n.key === k);
  const close = () => setOpen(null);
  const go = (v: View, sub = "") => { close(); ctx.go(v, sub); };
  const first = (n: NavItem) => (n.children ?? []).find((c) => c.show)?.sub ?? "";
  const tab = (n: NavItem) => <Tab key={n.key} tour={`nav-${n.key}`} icon={n.icon} label={shortLabel(n)} on={open === null && shown === n.key} onClick={() => go(n.key, first(n))} />;
  const left = tabs.slice(0, 2), right = tabs.slice(2);
  return (
    <>
      <nav aria-label="Sections" className="phone-tabs no-print fixed inset-x-0 bottom-0 z-40 border-t border-surface-3/70 bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex h-16 max-w-xl items-stretch px-1">
          {left.map(tab)}
          {quick.length > 0 && (
            <button data-tour="new-entry" type="button" aria-label="New entry" aria-haspopup="dialog" onClick={() => setOpen("new")} className="focusable flex flex-1 items-center justify-center">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-accent text-accent-ink transition-transform active:scale-95"><Plus size={24} strokeWidth={2.2} /></span>
            </button>
          )}
          {right.map(tab)}
          <Tab tour="nav-more" icon={Ellipsis} label="More" on={open === "more" || (open === null && !tabs.some((n) => n.key === shown))} onClick={() => setOpen("more")} />
        </div>
      </nav>

      {open === "new" && (
        <Sheet title="New entry" onClose={close}>
          <ul className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
            {quick.map((q) => <li key={q.label}><Row icon={q.icon} label={q.label} onClick={() => go(...q.go)} /></li>)}
          </ul>
        </Sheet>
      )}

      {open === "more" && (
        <Sheet title="More" onClose={close}>
          {rest.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {rest.map((n) => {
                const I = n.icon;
                return (
                  <button key={n.key} type="button" aria-current={shown === n.key ? "page" : undefined} onClick={() => go(n.key, first(n))}
                    className={`focusable flex h-[5.25rem] flex-col items-center justify-center gap-2 rounded-2xl px-1 text-center text-[0.84rem] font-medium leading-tight ${n.key === "market" ? "nav-market" : shown === n.key ? "bg-accent-soft text-accent" : "bg-surface text-ink"}`}>
                    <I size={21} strokeWidth={1.8} className={shown === n.key || n.key === "market" ? "" : "text-accent"} /><span>{shortLabel(n)}</span>
                  </button>
                );
              })}
            </div>
          )}
          <ul className="mt-3 divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
            {row("team") && <li><Row icon={UserCog} label="Team" onClick={() => go("team")} /></li>}
            {row("settings") && <li><Row icon={Settings} label="Settings" onClick={() => go("settings")} /></li>}
            {onPlan && <li><Row icon={CreditCard} label="Plan and referrals" onClick={() => { close(); onPlan(); }} /></li>}
            <li><Row icon={Compass} label="Quick tour" onClick={() => { close(); openTour(); }} /></li>
            {row("help") && <li><Row icon={LifeBuoy} label="How to use" onClick={() => go("help")} /></li>}
            {onSignOut && <li><Row icon={LogOut} label="Sign out" sub={ctx.me?.name ?? (ctx.mode === "offline" ? "Owner" : undefined)} onClick={() => { close(); onSignOut(); }} /></li>}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2 px-1 text-[0.86rem] text-ink-2">
            <ThemeToggle /><LangSwitch className="!bg-surface-2 !py-2" /><WhatsAppUpdates ctx={ctx} /><EmailUpdates ctx={ctx} /><InstallApp variant="icon" />
            {ctx.mode !== "offline" && <Link href="/contact" className="ml-auto py-2 font-medium text-accent">Contact us</Link>}
          </div>
          <p className="mt-3 px-1 text-[0.8rem] text-ink-3">Tally, planners and full settings are on the computer version.</p>
        </Sheet>
      )}
    </>
  );
}

function Tab({ icon: I, label, on, onClick, tour }: { icon: LucideIcon; label: string; on: boolean; onClick: () => void; tour?: string }) {
  return (
    <button data-tour={tour} type="button" aria-current={on ? "page" : undefined} onClick={onClick} className={`focusable flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[0.72rem] ${on ? "font-semibold text-accent" : "font-medium text-ink-2"}`}>
      <I size={22} strokeWidth={on ? 2.1 : 1.8} /><span className="max-w-full truncate">{label}</span>
    </button>
  );
}

function Row({ icon: I, label, sub, onClick }: { icon: LucideIcon; label: string; sub?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="focusable flex min-h-13 w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
      <I size={19} strokeWidth={1.8} className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
      {sub && <span className="truncate text-[0.82rem] text-ink-3">{sub}</span>}
      <ChevronRight size={16} className="shrink-0 text-ink-3" />
    </button>
  );
}
