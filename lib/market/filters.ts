// What someone is looking for on the marketplace, kept in the address so a search can be shared.
import { numText } from "./calc";

export type Filters = { q: string; kind: string; material: string[]; colour: string[]; use: string; mm: string[]; finish: string[]; city: string[]; company: string; max: string; area: string; from: string; sort: string };
export const EMPTY: Filters = { q: "", kind: "", material: [], colour: [], use: "", mm: [], finish: [], city: [], company: "", max: "", area: "", from: "", sort: "" };
export const LISTS = ["material", "colour", "mm", "finish", "city"] as const;
export const readFilters = (p: Record<string, string | string[] | undefined>): Filters => {
  const s = (k: string) => { const v = p[k]; return String(Array.isArray(v) ? v[0] ?? "" : v ?? "").slice(0, 120); };
  const l = (k: string) => s(k).split(",").map((x) => x.trim()).filter(Boolean);
  return { q: s("q"), kind: s("kind"), material: l("material"), colour: l("colour"), use: s("use"), mm: l("mm"), finish: l("finish"), city: l("city"), company: s("company"), max: numText(s("max")), area: numText(s("area")), from: s("from"), sort: s("sort") };
};
export const toQuery = (f: Filters) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(f)) { const t = Array.isArray(v) ? v.join(",") : v; if (t) p.set(k, t); } return p.toString(); };
