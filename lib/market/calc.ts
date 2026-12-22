// How much stone a job needs. Used by the calculator on the marketplace.
export type Need = { area: number; waste: number; slabSqft: number };

/** Extra stone to buy for cutting and matching: more for small rooms, stairs and book-matched walls. */
export const WASTE = [{ key: 8, label: "Simple floor" }, { key: 12, label: "Kitchen or bath" }, { key: 20, label: "Book-matched wall" }];

export function stoneNeed({ area, waste, slabSqft }: Need) {
  const buy = Math.max(0, area) * (1 + Math.max(0, waste) / 100);
  const up = (n: number) => Math.max(0, Math.ceil(n - 1e-6)) + 0;
  return { buy: up(buy), slabs: slabSqft > 0 ? up(buy / slabSqft) : 0 };
}
/** kg: sq ft × thickness × density (2.7 t per m³ is usual for marble and granite). */
export const stoneKg = (sqft: number, mm: number, density = 2.7) => Math.round(sqft * 0.092903 * mm * density);
export const cmToFtIn = (cm: number) => { const inch = Math.round(cm / 2.54); return `${Math.floor(inch / 12)}′ ${inch % 12}″`; };
export const nf = (n: number) => Math.round(n).toLocaleString("en-IN");
/** Keeps digits and one point: number boxes are plain text boxes, as everywhere in Sankhya OS. */
export function numText(v: string): string { const t = v.replace(/[^0-9.]/g, ""), p = t.indexOf("."); return p < 0 ? t : t.slice(0, p + 1) + t.slice(p + 1).replace(/\./g, ""); }

/** A price in words: the figure and its unit, and a second line when the company shows both. Null = not shown. */
export function priceText(x: { kind: "slab" | "block"; per: string; each: number }, rate: number): { main: string; unit: string; also: string } | null {
  if (!(rate > 0)) return null;
  if (x.kind === "block") return { main: `₹${nf(rate)}`, unit: x.per === "block" ? "for the block" : "per tonne", also: "" };
  if (x.per === "slab" && x.each > 0) return { main: `₹${nf(x.each)}`, unit: "a slab on average", also: "" };
  return { main: `₹${nf(rate)}`, unit: "per sq ft", also: x.per === "both" && x.each > 0 ? `About ₹${nf(x.each)} a slab` : "" };
}
