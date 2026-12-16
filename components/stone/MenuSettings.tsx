"use client";
import { useEffect, useState } from "react";
import { useLater } from "@/lib/useLater";
import { Check } from "lucide-react";
import type { Ctx } from "./StoneApp";
import { MENU_FIXED, MENU_OFF_BY_DEFAULT, menuOff, navFor } from "./StoneApp";
import { Section } from "./ui";

/** Settings → Menu: the company picks which sections appear in the left menu. Nothing is deleted; switching back brings it all back. */
export default function MenuSettings({ ctx }: { ctx: Ctx }) {
  const canEdit = ctx.edit("settings");
  const hidden = new Set(menuOff(ctx.root.settings));
  const items = navFor(ctx.mods, ctx.can, ctx.perms).filter((n) => n.show && !(ctx.mode === "offline" && n.key === "team"));
  const toggleable = items.filter((n) => !MENU_FIXED.includes(n.key));
  const kidsOf = (n: (typeof items)[number]) => (n.children ?? []).filter((c) => c.show);
  const isOn = (key: string) => !hidden.has(key);
  const shown = toggleable.filter((n) => isOn(n.key) && (!kidsOf(n).length || kidsOf(n).some((c) => isOn(`${n.key}:${c.sub}`)))).length;

  const save = (key: string, on: boolean, also: string[] = []) => {
    ctx.update((d) => {
      const set = new Set(d.settings.hiddenNav ?? []);
      const shown = new Set(d.settings.shownNav ?? []);
      for (const k of [key, ...also]) {
        if (MENU_OFF_BY_DEFAULT.includes(k)) { if (on) shown.add(k); else shown.delete(k); }
        else if (on) set.delete(k); else set.add(k);
      }
      d.settings.hiddenNav = set.size ? [...set] : undefined;
      d.settings.shownNav = shown.size ? [...shown] : undefined;
    });
  };
  // Switching a sub-item off when it is the last one left switches the whole section off; switching a section on brings back its sub-items if all were off.
  const toggleSection = (n: (typeof items)[number], on: boolean) => {
    const kids = kidsOf(n).map((c) => `${n.key}:${c.sub}`);
    save(n.key, on, on && kids.length && kids.every((k) => hidden.has(k)) ? kids : []);
  };
  const toggleChild = (n: (typeof items)[number], sub: string, on: boolean) => {
    const others = kidsOf(n).filter((c) => c.sub !== sub && isOn(`${n.key}:${c.sub}`));
    if (!on && !others.length) save(n.key, false);
    else save(`${n.key}:${sub}`, on);
  };
  const showAll = () => ctx.update((d) => { d.settings.hiddenNav = undefined; d.settings.shownNav = [...MENU_OFF_BY_DEFAULT]; });

  return (
    <Section title="Menu" aside={hidden.size > 0 && canEdit ? <button className="btn btn-quiet btn-sm" onClick={showAll}>Show all</button> : undefined}>
      <p className="-mt-1 mb-3 text-[0.86rem] text-ink-3">
        Hide sections you don’t use; records stay. {shown} of {toggleable.length} shown.
      </p>
      <ul className="divide-y divide-surface-2 rounded-2xl bg-surface">
        {items.map((n) => {
          const fixed = MENU_FIXED.includes(n.key);
          const kids = kidsOf(n);
          const on = fixed || (isOn(n.key) && (!kids.length || kids.some((c) => isOn(`${n.key}:${c.sub}`))));
          const Icon = n.icon;
          return (
            <li key={n.key} className="px-4 py-2">
              <div className="flex items-center gap-3">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${on ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-surface-2 text-ink-3"}`}><Icon size={18} strokeWidth={1.8} /></span>
                <span className="min-w-0 flex-1">
                  <span className={`block font-medium ${on ? "" : "text-ink-3"}`}>{n.label}</span>
                  {fixed && <span className="block text-[0.8rem] text-ink-3">Always shown</span>}
                </span>
                {!fixed && <Switch on={on} disabled={!canEdit} label={`Show ${n.label}`} onChange={(v) => toggleSection(n, v)} />}
              </div>
              {kids.length > 1 && on && !fixed && (
                <div className="mt-2.5 flex flex-wrap gap-1.5 pl-12">
                  {kids.map((c) => {
                    const k = isOn(`${n.key}:${c.sub}`);
                    return (
                      <button key={c.sub} type="button" aria-pressed={k} disabled={!canEdit} onClick={() => toggleChild(n, c.sub, !k)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[0.82rem] transition-colors disabled:opacity-60 ${k ? "border-transparent bg-[var(--accent-soft)] text-[var(--accent)]" : "border-surface-2 text-ink-3 line-through decoration-ink-3/40"}`}>
                        {k && <Check size={13} strokeWidth={2.4} />}{c.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/**
 * The app's on/off switch. It flips the moment it is pressed, while a company account saves in the background, and
 * follows the saved value when that changes. The knob slides; the whole switch is the target.
 */
export function Switch({ on, onChange, disabled, label, instant }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; /** the caller keeps its own copy and saves later itself */ instant?: boolean }) {
  const [v, setV] = useState(on);
  useEffect(() => { setV(on); }, [on]);
  // Paint the flip first; tell the page once clicking stops, and only if it ended somewhere new.
  const later = useLater<boolean>((n) => { if (n !== on) onChange(n); }, 250);
  return (
    <button type="button" role="switch" aria-checked={v} aria-label={label} disabled={disabled} onClick={() => { const n = !v; setV(n); if (instant) onChange(n); else later.set(n); }}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer touch-manipulation select-none items-center rounded-full outline-none transition-colors duration-[180ms] ease-out focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 ${v ? "bg-accent" : "bg-surface-3 hover:bg-[color-mix(in_srgb,var(--surface-3)_85%,var(--ink))]"}`}>
      <span aria-hidden className={`pointer-events-none h-5 w-5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.25)] will-change-transform transition-transform duration-[180ms] ease-[cubic-bezier(0.3,1.4,0.5,1)] motion-reduce:transition-none ${v ? "translate-x-6" : "translate-x-1"}`} />
    </button>
  );
}
