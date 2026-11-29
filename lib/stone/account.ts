// Settings for a new account from the sign-up form: one business, or a group of firms (mine, manufacturing, distribution).
// Used by sign-up on the website and by the first run of the pen drive edition.
import { DEFAULT_SETTINGS } from "./seed";
import { presetModules } from "./modules";
import { kindModules } from "./firms";
import { uid } from "./calc";
import type { Firm, Modules, StoneSettings } from "./types";

export type Biz = { kind: "mine" | "processing" | "distribution"; name: string; gstin: string };
export type Setup = { gstin?: string; address?: string; city?: string; state?: string; phone?: string; pincode?: string; invoicePrefix?: string; modules?: Partial<Modules>; businesses?: Biz[] };

const FLOW = ["mine", "processing", "distribution"] as const;
const initials = (name: string) => name.replace(/[^A-Za-z ]/g, "").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").toUpperCase().slice(0, 4) || "INV";
const prefixOf = (name: string) => `${initials(name)}/26-27/`;
// Each firm numbers its own invoices; a short code per business keeps the series apart.
const CODE = { mine: "MIN", processing: "MFG", distribution: "DST" } as const;

/**
 * The parent account and the businesses ticked at sign-up. One business: the account is that company.
 * Two or three: each becomes a firm of the group (mine, manufacturing, distribution, in that order).
 */
export function accountSettings(group: string, setup: Setup): StoneSettings {
  const city = String(setup.city ?? "").slice(0, 60);
  const state = String(setup.state ?? "08").slice(0, 2);
  const phone = String(setup.phone ?? "").slice(0, 20);
  const list = (Array.isArray(setup.businesses) ? setup.businesses : [])
    .filter((b) => FLOW.includes(b?.kind))
    .filter((b, i, a) => a.findIndex((x) => x.kind === b.kind) === i)
    .sort((a, b) => FLOW.indexOf(a.kind) - FLOW.indexOf(b.kind))
    .map((b) => ({ kind: b.kind, name: String(b.name ?? "").trim().slice(0, 80) || group, gstin: String(b.gstin ?? "").toUpperCase().replace(/\s/g, "").slice(0, 15) }));
  if (!list.length) return settingsFor(group, setup, phone);
  const base = settingsFor(group, { ...setup, modules: undefined }, phone);
  if (list.length === 1) {
    const b = list[0];
    return { ...base, company: b.name, gstin: b.gstin, invoicePrefix: prefixOf(b.name), modules: kindModules(b.kind) };
  }
  const firms: Firm[] = list.map((b) => ({ id: uid(), name: b.name, kind: b.kind, gstin: b.gstin, address: "", city, state, pincode: "", phone, invoicePrefix: `${initials(group)}-${CODE[b.kind]}/26-27/`, modules: kindModules(b.kind) }));
  const modules = presetModules({});
  for (const f of firms) for (const k of Object.keys(modules) as (keyof Modules)[]) modules[k] = modules[k] || !!f.modules[k];
  return { ...base, company: group, modules, firms };
}

function settingsFor(company: string, setup: Setup, phone: string): StoneSettings {
  return {
    ...DEFAULT_SETTINGS,
    company, gstin: String(setup.gstin ?? "").toUpperCase().slice(0, 15), address: String(setup.address ?? "").slice(0, 160),
    city: String(setup.city ?? "").slice(0, 60), state: String(setup.state ?? "08").slice(0, 2), phone: String(setup.phone ?? phone).slice(0, 20),
    pincode: String(setup.pincode ?? "").slice(0, 6), invoicePrefix: String(setup.invoicePrefix ?? "INV/26-27/").slice(0, 20),
    ownMines: [], machines: DEFAULT_SETTINGS.machines,
    modules: presetModules((setup.modules ?? { depot: true }) as Partial<Modules>),
  };
}

