"use client";
import { useEffect, type RefObject } from "react";
import { canAddSlabs } from "./AddSlabs";
import { canPay } from "./Ledgers";
import { jobOnly, jwOutOn } from "@/lib/stone/modules";
import { Drawer } from "./ui";
import type { Ctx, NavItem, View } from "./StoneApp";

/** A keyboard shortcut: Alt + a letter opens a new entry. */
type Shortcut = { code: string; key: string; label: string; go: [View, string] };

/** The new-entry shortcuts this person can use here (same rights as the + New buttons). */
export function shortcutsFor(ctx: Ctx, nav: NavItem[]): Shortcut[] {
  const M = ctx.mods;
  const has = (k: View) => nav.some((n) => n.key === k && n.show);
  const kid = (k: View, s: string) => !!nav.find((n) => n.key === k)?.children?.some((c) => c.sub === s && c.show);
  const buyBlocks = ctx.edit("blocks") && !jobOnly(M) && (M.buyBlocks || M.imports || M.processing || jwOutOn(M));
  const buySlabs = ctx.edit("stock") && !jobOnly(M) && (M.trading || M.depot);
  return ([
    has("sales") && ctx.edit("sales") && { code: "KeyN", key: "N", label: "New sale", go: ["sales", "new"] },
    has("purchases") && (buyBlocks || buySlabs) && { code: "KeyP", key: "P", label: "New purchase", go: ["purchases", buyBlocks ? "domestic:new" : "slabs:new"] },
    has("ledgers") && kid("ledgers", "customer") && canPay(ctx, "customer") && { code: "KeyR", key: "R", label: "Receipt from a customer", go: ["ledgers", "customer:new"] },
    has("ledgers") && kid("ledgers", "supplier") && canPay(ctx, "supplier") && { code: "KeyY", key: "Y", label: "Payment to a supplier", go: ["ledgers", "supplier:new"] },
    has("unit") && !!M.jobwork && ctx.edit("jobwork") && kid("unit", "jobwork") && { code: "KeyJ", key: "J", label: "New job order", go: ["unit", "jobwork:new"] },
    has("inventory") && canAddSlabs(ctx) && !jobOnly(M) && { code: "KeyL", key: "L", label: "Create new slab", go: ["inventory", "slabs:add"] },
  ] as (Shortcut | false)[]).filter((s): s is Shortcut => !!s);
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
};
/** A form or panel is open: the page has a form footer or a dialog. */
const formOpen = () => !!document.querySelector(".form-foot, [role=dialog]");
/** The open form's main button: in the last form footer on screen, else Save settings. */
function saveButton(): HTMLButtonElement | null {
  const feet = [...document.querySelectorAll<HTMLElement>(".form-foot")];
  const scope: ParentNode = feet[feet.length - 1] ?? document;
  const btns = [...scope.querySelectorAll<HTMLButtonElement>("button.btn-primary")].filter((b) => b.offsetParent !== null);
  // The footer's main button (Save, Add 1 block, Make job order…); not one that opens another entry or sends something.
  return btns.find((b) => !/receipt|payment|entry|print|share|whatsapp|send|download|pdf/i.test(b.textContent ?? "")) ?? null;
}

/** Computer only: Alt + letter for new entries, Ctrl+K or / for search, Ctrl+S to save, ? for the list. */
/** What the shortcuts act on, kept fresh by the app on every render. */
export type ShortcutState = { ctx: Ctx; nav: NavItem[]; on: boolean } | null;

export function useShortcuts(state: RefObject<ShortcutState>, openHelp: () => void) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const st = state.current;
      if (!st?.on) return;
      const { ctx } = st;
      const list = shortcutsFor(ctx, st.nav);
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        const s = list.find((x) => x.code === e.code);
        if (!s) return;
        e.preventDefault();
        if (formOpen()) { ctx.say("Save or close the open form first"); return; }
        ctx.go(...s.go);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === "KeyS") {
        e.preventDefault();
        const b = saveButton();
        if (!b) ctx.say("Nothing to save here");
        // Not ready yet: say what is missing (forms show it beside the button).
        else if (b.disabled) ctx.say(b.parentElement?.querySelector("span")?.textContent?.trim() || "Fill in the form first");
        else b.click();
        return;
      }
      const search = () => document.querySelector<HTMLInputElement>('input[aria-label="Search everything"]');
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === "KeyF") { const s = search(); if (s) { e.preventDefault(); s.focus(); s.select(); } return; }
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") { const s = search(); if (s) { e.preventDefault(); s.focus(); } return; }
      if (e.key === "?") { e.preventDefault(); openHelp(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [state, openHelp]);
}

/** The list of shortcuts, opened with ? or from Settings. */
export function ShortcutHelp({ ctx, nav, onClose }: { ctx: Ctx; nav: NavItem[]; onClose: () => void }) {
  return (
    <Drawer open title="Keyboard shortcuts" sub="On a computer: the web app and the pen drive" onClose={onClose}>
      <ShortcutList ctx={ctx} nav={nav} />
    </Drawer>
  );
}

/** Every shortcut this person can use, with its keys. */
export function ShortcutList({ ctx, nav }: { ctx: Ctx; nav: NavItem[] }) {
  const rows: [string, string][] = [
    ...shortcutsFor(ctx, nav).map((s) => [`Alt + ${s.key}`, s.label] as [string, string]),
    ["Ctrl + S", "Save the open form"],
    ["Esc", "Close the open panel"],
    ["Ctrl + F  or  /", "Search everything"],
    ["?", "Show this list"],
  ];
  return (
    <>
      <ul className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
        {rows.map(([k, l]) => (
          <li key={k} className="flex items-center gap-4 px-4 py-2.5">
            <span className="min-w-0 flex-1">{l}</span>
            <kbd className="num whitespace-nowrap rounded-lg border border-surface-2 bg-ground px-2 py-0.5 text-[0.84rem] font-semibold">{k}</kbd>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[0.84rem] text-ink-3">New entries open only when no other form is open, so nothing typed is lost. The keys also show beside the buttons.</p>
    </>
  );
}

/** The keys beside a button, on a computer only (phones have no shortcuts). */
export function Key({ k }: { k: string }) {
  return <kbd aria-hidden className="ml-1 hidden rounded border border-current px-1 py-px text-[0.68rem] font-semibold leading-none opacity-55 lg:inline-block">{k}</kbd>;
}

/** Settings asks for the list with this window event. */
export const OPEN_SHORTCUTS = "sos:shortcuts";
