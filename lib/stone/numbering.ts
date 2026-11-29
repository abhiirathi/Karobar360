// Running numbers for invoices and blocks. The owner types the first number once (Settings → Numbering, or
// on the first invoice / block itself); every later one follows it automatically, and any single number can
// still be typed by hand.
import type { StoneDB } from "./types";

/** "SGM/26-27/0041" → prefix "SGM/26-27/", number 41, width 4, suffix "". Null when there is no number in it. */
export function parseNo(no: string) {
  const m = /^(.*?)(\d+)(\D*)$/.exec(no.trim());
  return m ? { prefix: m[1], n: Number(m[2]), width: m[2].length, suffix: m[3] } : null;
}

/**
 * The number after `first` in its series: one more than the highest number already used with the same prefix
 * and ending, or `first` itself while nothing in the series is used yet. Never one that is already taken.
 */
export function nextInSeries(first: string, used: string[]) {
  const p = parseNo(first);
  if (!p) return first.trim();
  const key = (x: string) => x.trim().toUpperCase();
  const taken = new Set(used.map(key));
  const same = used.map((u) => parseNo(u)).filter((x) => x && x.prefix.toUpperCase() === p.prefix.toUpperCase() && x.suffix.toUpperCase() === p.suffix.toUpperCase());
  let n = same.length ? Math.max(p.n, ...same.map((x) => x!.n + 1)) : p.n;
  const fmt = (k: number) => `${p.prefix}${String(k).padStart(p.width, "0")}${p.suffix}`;
  while (taken.has(key(fmt(n)))) n++;
  return fmt(n);
}

/**
 * Invoice number offered for the next sale of the firm on screen (db is already scoped to that firm).
 * 1. The first invoice no. set in Settings, and the series it starts.
 * 2. Else the series of the latest invoice, so a number typed by hand on the first invoice carries on.
 * 3. Else the invoice prefix and 0001.
 */
export function nextInvoiceNo(db: StoneDB, sales = db.sales) {
  const used = sales.map((s) => s.invoiceNo).filter(Boolean);
  const first = db.settings.firstInvoiceNo?.trim();
  if (first) return nextInSeries(first, used);
  const last = [...sales].reverse().find((s) => parseNo(s.invoiceNo ?? ""));
  if (last) return nextInSeries(last.invoiceNo, used);
  return nextInSeries(`${db.settings.invoicePrefix}0001`, used);
}

/** Block number from the first block no. in Settings, or null when none is set (each quality then has its own series). */
export function nextBlockFromFirst(db: StoneDB, taken: string[] = []) {
  const first = db.settings.firstBlockNo?.trim();
  return first ? nextInSeries(first, [...db.blocks.map((b) => b.no), ...taken]) : null;
}

/** Block no. offered on a new block: the Settings series, else the series of the latest block entered, else blank. */
export function nextBlockNoOffered(db: StoneDB) {
  const fromFirst = nextBlockFromFirst(db);
  if (fromFirst) return fromFirst;
  const last = [...db.blocks].reverse().find((b) => parseNo(b.no ?? ""));
  return last ? nextInSeries(last.no, db.blocks.map((b) => b.no)) : "";
}
