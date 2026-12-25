// Finding a stone by words, also when they are not spelt as the yard spells them: "carara" finds Carrara.
import { COLOURS, MATERIALS, colourLabel, materialLabel } from "./stones";
import type { Listing } from "./types";

const split = (t: string) => t.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
export const hayOf = (x: Listing) => `${x.name} ${x.aliases.join(" ")} ${x.code} ${materialLabel(x.material)} ${colourLabel(x.colour)} ${x.finish} ${x.company} ${x.city} ${x.kind} ${x.imported ? "imported" : "indian"}`.toLowerCase();
/** Words that mean something by themselves: "black" is never a misspelt "block", in stock or not. */
const REAL = new Set([...COLOURS, ...MATERIALS].flatMap((x) => split(x.label)).concat("slab", "slabs", "block", "blocks", "indian", "imported", "stone"));

/** Letters to change, add, drop or swap to get from one word to the other; stops counting past `max`. */
export function apart(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let two: number[] = [], one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const now = [i];
    for (let j = 1; j <= b.length; j++) {
      now[j] = Math.min(one[j] + 1, now[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) now[j] = Math.min(now[j], two[j - 2] + 1);
    }
    if (Math.min(...now) > max) return max + 1;
    two = one; one = now;
  }
  return one[b.length];
}

/** The word in stock this one was probably meant to be, or "". Lot numbers and short words are taken as typed. */
export function meant(word: string, known: Iterable<string>): string {
  if (word.length < 4 || /\d/.test(word) || REAL.has(word)) return "";
  const max = word.length >= 8 ? 2 : 1;
  let best = "", d = max + 1;
  for (const k of known) if (k.length > 3) { const n = apart(word, k, max); if (n < d) { d = n; best = k; } }
  return best;
}
export const wordsOf = (xs: Listing[]) => new Set(xs.flatMap((x) => split(`${x.name} ${x.aliases.join(" ")} ${x.city} ${materialLabel(x.material)} ${colourLabel(x.colour)}`)));

/** The listings that have every word, and, when nothing did as typed, the spelling that was used instead. */
export function find(q: string, xs: Listing[]): { hit: (x: Listing) => boolean; as: string } {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { hit: () => true, as: "" };
  const hay = new Map(xs.map((x) => [x, hayOf(x)])), has = (ws: string[]) => (x: Listing) => { const h = hay.get(x) ?? hayOf(x); return ws.every((w) => h.includes(w)); };
  if (xs.some(has(words))) return { hit: has(words), as: "" };
  const all = [...hay.values()], known = wordsOf(xs), fixed = words.map((w) => (all.some((h) => h.includes(w)) ? w : meant(w, known) || w));
  return xs.some(has(fixed)) ? { hit: has(fixed), as: fixed.join(" ") } : { hit: has(words), as: "" };
}
