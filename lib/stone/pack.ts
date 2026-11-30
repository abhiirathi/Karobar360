// Pen drive packages (Silver, Gold, Platinum): how many firms a drive may keep and how many types of business.
// The package comes from the licence (lib/license.ts); these helpers count what the drive has and say what is over.
import { PACKS, packOfCode, type Pack } from "@/lib/license";
import { modulesOf } from "./modules";
import type { Modules, StoneSettings } from "./types";

export type BizType = "mine" | "manufacturing" | "distribution";
export const TYPE_LABEL: Record<BizType, string> = { mine: "mine", manufacturing: "manufacturing", distribution: "distribution" };

/** Types of business a set of sections covers. */
export function typesOf(m: Modules): BizType[] {
  const t: BizType[] = [];
  if (m.quarry) t.push("mine");
  if (m.processing || m.buyBlocks || m.jobwork) t.push("manufacturing");
  if (m.depot || m.trading || m.imports || m.exports) t.push("distribution");
  return t;
}

/** Firms on the drive and the types of business they cover. One company without firms counts as one firm. */
export function usage(s: StoneSettings): { firms: number; types: BizType[] } {
  const firms = s.firms ?? [];
  const mods = firms.length ? firms.map((f) => f.modules) : [modulesOf(s)];
  return { firms: Math.max(1, firms.length), types: [...new Set(mods.flatMap(typesOf))] };
}

/** What goes past the package, in words; null when it fits. */
export function overPack(pack: Pack, u: { firms: number; types: BizType[] }): string | null {
  const P = PACKS[pack];
  if (u.firms > P.firms) return `The ${P.label} package allows ${P.firms} firm${P.firms > 1 ? "s" : ""}, not ${u.firms}.`;
  if (u.types.length > P.types) return `The ${P.label} package allows ${P.types === 1 ? "one type of business" : `${P.types} types of business`}, not ${u.types.length} (${u.types.map((t) => TYPE_LABEL[t]).join(", ")}).`;
  return null;
}

/** Before a code is sent: does this drive fit the package the code opens? Error text, or null. */
export function codeFits(code: string, s: StoneSettings): string | null {
  const pack = packOfCode(code);
  if (!pack) return null;
  const over = overPack(pack, usage(s));
  return over ? `${over} Remove the extra firms or types in Settings, or ask the provider for a bigger package code.` : null;
}

/** Settings after a change (firm added, type switched on): error text when it goes past the package, else null. */
export const changeFits = (pack: Pack, next: StoneSettings) => {
  const over = overPack(pack, usage(next));
  return over ? `${over} Ask the provider for a bigger package.` : null;
};

// ─── Over the package: view only, except the firms the owner keeps in use ───

export type PackLock = {
  over: string; // why the drive is over its package
  readOnly: boolean; // what is open now can't be changed
  active: string[]; // firms kept in use (valid choice), else empty
  firmsMode: boolean; // the drive has firms to choose from; else one company with too many types
};

/** The firms kept in use, if that choice fits the package. */
export function activeChoice(pack: Pack, s: StoneSettings): string[] {
  const firms = s.firms ?? [];
  const sel = (s.activeFirms ?? []).filter((id) => firms.some((f) => f.id === id));
  if (!firms.length || !sel.length) return [];
  return overPack(pack, usage({ ...s, firms: firms.filter((f) => sel.includes(f.id)) })) ? [] : sel;
}

/**
 * Pen drive past its package (a renewal with a smaller code): everything is view only, except the firms the owner
 * picked in Settings → Package, which work as usual while one of them is open. Null when the drive fits.
 */
export function packLock(pack: Pack | null | undefined, s: StoneSettings, firmId: string | null): PackLock | null {
  if (!pack) return null;
  const over = overPack(pack, usage(s));
  if (!over) return null;
  const firmsMode = (s.firms ?? []).length > 0;
  const active = activeChoice(pack, s);
  return { over, active, firmsMode, readOnly: !(firmId && active.includes(firmId)) };
}

/**
 * What may still be saved while view only: the choice of firms in use, which sections (types) are switched on,
 * the dashboard look and the start date. A change to anything else is refused.
 */
export function onlyPackChanges(before: unknown, after: unknown): boolean {
  const strip = (d: unknown) => {
    const x = structuredClone(d) as { settings?: Record<string, unknown> & { firms?: Record<string, unknown>[] } };
    if (x.settings) {
      for (const k of ["activeFirms", "modules", "dashboard", "startedOn"]) delete x.settings[k];
      for (const f of x.settings.firms ?? []) delete f.modules;
    }
    return JSON.stringify(x);
  };
  return strip(before) === strip(after);
}

/** Sections that make each type of business; switched off to keep a company inside its package. */
export const TYPE_MODULES: Record<BizType, (keyof Modules)[]> = {
  mine: ["quarry"],
  manufacturing: ["processing", "buyBlocks", "jobwork"],
  distribution: ["depot", "trading", "imports", "exports"],
};
