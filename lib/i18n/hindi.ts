// Hindi for the whole stone app, switched per device (sidebar → हिंदी / English).
// The screens are written in English; when Hindi is on, every piece of text the app shows is looked up in
// lib/i18n/hi.json as it appears on screen (exact text, or a pattern such as "{0} blocks"), so new screens show up in
// English until their text is added there. Nothing typed by people (names, notes, numbers) is changed: only text found in
// the list is. Printed documents (.print-area: invoices, challans) and anything marked translate="no" stay in English.
// Add or fix a translation: edit lib/i18n/hi.json (scripts/i18n-extract.cjs lists what is missing).

export type Lang = "en" | "hi";
const KEY = "sankhya.lang";

export function savedLang(): Lang {
  try { return localStorage.getItem(KEY) === "hi" ? "hi" : "en"; } catch { return "en"; }
}

type Dict = { exact: Record<string, string>; patterns: Record<string, string> };
type Pat = { re: RegExp; out: string; key: string; plural: boolean[] };
let dict: Dict | null = null;
let pats: Pat[] = [];
const cache = new Map<string, string | null>();

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function compile(d: Dict) {
  pats = Object.entries(d.patterns).map(([en, out]) => {
    const parts = en.split(/\{\d+\}/);
    const order = [...en.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1]));
    // Holes become capture groups in the order they appear; the output refers to them by their original number.
    let re = "^" + esc(parts[0]);
    for (let i = 1; i < parts.length; i++) re += "(.*?)" + esc(parts[i]);
    const key = parts.reduce((a, p) => (p.trim().length > a.length ? p.trim() : a), "");
    const remap = out.replace(/\{(\d+)\}/g, (_, n) => `{${order.indexOf(Number(n))}}`);
    // "block{1}" is a plural ending: it may only stand for "", "s" or "es".
    const plural = parts.slice(0, -1).map((p, i) => /[A-Za-z]$/.test(p) && !/^[A-Za-z]/.test(parts[i + 1]));
    return { re: new RegExp(re + "$", "s"), out: remap, key, plural };
  }).sort((a, b) => b.key.length - a.key.length);
}

// A hole stands for data (a number, a name, a code), never for ordinary English words: a short pattern like
// "Block {0}" must not swallow a sentence such as "Block to slab, at the real cost".
const UNITS = new Set(["sq", "ft", "mm", "cm", "kg", "km", "cbm", "t", "m", "in"]);
const PHRASE = /^[a-z]+(?:[ ,'’-]+[a-z]+)+[.,:;]?$/;
function fits(p: Pat, m: RegExpExecArray) {
  for (let i = 1; i < m.length; i++) {
    const v = m[i] ?? "";
    if (p.plural[i - 1]) { if (!/^(s|es)?$/.test(v)) return false; continue; }
    if (PHRASE.test(v.trim()) && !(dict!.exact[v.trim()])) return false;
    if (/^[A-Z][a-z]+(?: [a-z]+){2,}/.test(v.trim())) return false;
    // Ordinary English words in a hole (units like sq ft or mm aside) mean the pattern caught a sentence.
    if ((v.match(/\b[a-z]{2,}\b/g) ?? []).filter((w) => !UNITS.has(w)).length >= 1 && /\s/.test(v.trim()) && !dict!.exact[v.trim()]) return false;
  }
  return true;
}

/** Loads the list without a page (tests). */
export function loadDict(d: Dict) { dict = d; compile(d); cache.clear(); }

/** The Hindi for a piece of English text, or null when there is none. Keeps the spaces around it. */
export function hi(text: string): string | null {
  if (!dict) return null;
  const t = text.replace(/\s+/g, " ").trim();
  if (!t || !/[A-Za-z]/.test(t)) return null;
  let out = cache.get(t);
  if (out === undefined) {
    out = dict.exact[t] ?? null;
    if (out == null) {
      for (const p of pats) {
        if (p.key && !t.includes(p.key)) continue;
        const m = p.re.exec(t);
        if (!m || !fits(p, m)) continue;
        out = p.out.replace(/\{(\d+)\}/g, (_, i) => { const v = m[Number(i) + 1] ?? ""; return dict!.exact[v.trim()] ?? v; });
        break;
      }
    }
    if (cache.size > 20000) cache.clear();
    cache.set(t, out);
  }
  if (out == null) return null;
  const lead = /^\s*/.exec(text)![0], tail = /\s*$/.exec(text)![0];
  return lead + out + tail;
}

const SKIP = "script,style,textarea,code,pre,svg title,[translate=no],.print-area,.notranslate,[contenteditable=true]";
const ATTRS = ["placeholder", "title", "aria-label"] as const;
const mine = new WeakMap<Node, string>();
const mineAttr = new WeakMap<Element, Record<string, string>>();
const skipped = (el: Element | null) => !el || !!el.closest(SKIP);

function text(n: Text) {
  const v = n.data;
  if (mine.get(n) === v || skipped(n.parentElement)) return;
  const h = hi(v);
  if (h != null && h !== v) { mine.set(n, h); n.data = h; }
}
function attrs(el: Element) {
  if (skipped(el)) return;
  const done = mineAttr.get(el) ?? {};
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v || done[a] === v) continue;
    const h = hi(v);
    if (h != null && h !== v) { done[a] = h; el.setAttribute(a, h); }
  }
  mineAttr.set(el, done);
}
function walk(root: Node) {
  if (root.nodeType === 3) return text(root as Text);
  if (root.nodeType !== 1) return;
  const el = root as Element;
  if (skipped(el)) return;
  attrs(el);
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) text(n as Text);
    else attrs(n as Element);
  }
}

let observer: MutationObserver | null = null;

/** Turns Hindi on for the page: translates what is there now and everything that appears or changes later. */
export async function startHindi() {
  document.documentElement.lang = "hi";
  if (!dict) { dict = (await import("./hi.json")).default as Dict; compile(dict); }
  if (observer) return;
  walk(document.body);
  observer = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") text(m.target as Text);
      else if (m.type === "attributes") attrs(m.target as Element);
      else m.addedNodes.forEach(walk);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
}

/** Saves the choice for this device. Back to English reloads, so every screen is drawn fresh in English. */
export function setLang(l: Lang) {
  try { localStorage.setItem(KEY, l); } catch {}
  if (l === "hi") void startHindi();
  else location.reload();
}
