"use client";
import { Check } from "lucide-react";
import type { Ctx } from "./StoneApp";
import { MENU_FIXED, navFor } from "./StoneApp";
import { Section } from "./ui";

/** Settings → Menu: the company picks which sections appear in the left menu. Nothing is deleted; switching back brings it all back. */
export default function MenuSettings({ ctx }: { ctx: Ctx }) {
  const canEdit = ctx.edit("settings");
  const hidden = new Set(ctx.root.settings.hiddenNav ?? []);
  const items = navFor(ctx.mods, ctx.can, ctx.perms).filter((n) => n.show && !(ctx.mode === "offline" && n.key === "team"));
  const toggleable = items.filter((n) => !MENU_FIXED.includes(n.key));
  const kidsOf = (n: (typeof items)[number]) => (n.children ?? []).filter((c) => c.show);
  const isOn = (key: string) => !hidden.has(key);
  const shown = toggleable.filter((n) => isOn(n.key) && (!kidsOf(n).length || kidsOf(n).some((c) => isOn(`${n.key}:${c.sub}`)))).length;

  const save = (key: string, on: boolean, also: string[] = []) => {
    ctx.update((d) => {
      const set = new Set(d.settings.hiddenNav ?? []);
      for (const k of [key, ...also]) { if (on) set.delete(k); else set.add(k); }
      d.settings.hiddenNav = set.size ? [...set] : undefined;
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
  const showAll = () => ctx.update((d) => { d.settings.hiddenNav = undefined; });

  return (
    <Section title="Menu" aside={hidden.size > 0 && canEdit ? <button className="btn btn-quiet btn-sm" onClick={showAll}>Show all</button> : undefined}>
      <p className="-mt-1 mb-3 text-[0.9rem] text-ink-2">
        Keep only the sections your company uses. A switched-off section leaves the menu for everyone; its records stay and come back when you switch it on. {shown} of {toggleable.length} sections shown{ctx.firms.length > 1 ? ", same for every firm" : ""}.
      </p>
      <ul className="divide-y divide-surface-2 rounded-2xl bg-surface">
        {items.map((n) => {
          const fixed = MENU_FIXED.includes(n.key);
          const kids = kidsOf(n);
          const on = fixed || (isOn(n.key) && (!kids.length || kids.some((c) => isOn(`${n.key}:${c.sub}`))));
          const Icon = n.icon;
          return (
            <li key={n.key} className="px-4 py-3">
              <div className="flex items-center gap-3">
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${on ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-surface-2 text-ink-3"}`}><Icon size={18} strokeWidth={1.8} /></span>
                <span className="min-w-0 flex-1">
                  <span className={`block font-medium ${on ? "" : "text-ink-3"}`}>{n.label}</span>
                  {fixed && <span className="block text-[0.8rem] text-ink-3">Always shown</span>}
                </span>
                {!fixed && <Switch on={on} disabled={!canEdit} label={`Show ${n.label}`} onChange={(v) => toggleSection(n, v)} />}
              </div>
              {kids.length > 1 && on && (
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
      <p className="mt-2 text-[0.82rem] text-ink-3">Sections for work your business doesn&rsquo;t do are set under &ldquo;What your business does&rdquo;; what each person can open is set under Team.</p>
    </Section>
  );
}

export function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50 ${on ? "bg-[var(--accent)]" : "bg-ink-3/30"}`}>
      <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${on ? "translate-x-5" : "translate-x-0"}`} />
    </button>
  );
}
