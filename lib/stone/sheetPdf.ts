// A table as a PDF: A4 landscape, header on every page, page numbers. Real text, so it can be searched and stays small.
import type { jsPDF } from "jspdf";
import { dmy, today } from "./calc";
import { plain, save, type Cell, type Sheet } from "./sheetExport";

const PX = 4; // canvas pixels per pt, for text the PDF's own font cannot write

/** The PDF's font has Latin letters only: ₹ becomes Rs, and Hindi names are drawn as small pictures. */
export const latin = (t: string) => t.replace(/₹\//g, "Rs/").replace(/₹\s?/g, "Rs ").replace(/[–—−]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...");
const odd = (t: string) => /[^\x20-\x7E\u00A0-\u00FF]/.test(t);

export function put(doc: jsPDF, t: string, x: number, y: number, size: number, max: number, right: boolean, bold = false) {
  if (!t) return;
  doc.setFontSize(size);
  doc.setFont("helvetica", bold ? "bold" : "normal");
  if (!odd(t)) {
    let s = t;
    if (doc.getTextWidth(s) > max) { while (s.length > 1 && doc.getTextWidth(`${s}...`) > max) s = s.slice(0, -1); s = `${s.trimEnd()}...`; }
    doc.text(s, right ? x + max : x, y, right ? { align: "right" } : undefined);
    return;
  }
  const c = document.createElement("canvas"), g = c.getContext("2d");
  if (!g) return;
  const font = `${bold ? "600 " : ""}${size * PX}px "Nirmala UI", "Noto Sans Devanagari", "Kohinoor Devanagari", sans-serif`;
  g.font = font;
  const mm = 25.4 / 72 / PX;
  c.width = Math.max(1, Math.ceil(Math.min(g.measureText(t).width, max / mm)));
  c.height = Math.ceil(size * PX * 1.6);
  const h = c.getContext("2d")!;
  h.font = font;
  h.textBaseline = "alphabetic";
  h.fillText(t, 0, size * PX * 1.15);
  const w = c.width * mm;
  doc.addImage(c.toDataURL("image/png"), "PNG", right ? x + max - w : x, y - size * PX * 1.15 * mm, w, c.height * mm);
}

const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function tablePdf(sheet: Sheet, top: { company: string; title: string; sub?: string }): Promise<jsPDF> {
  const { jsPDF: PDF } = await import("jspdf");
  const s = plain(sheet);
  const cols = (s.pdf ?? s.head.map((_, i) => i));
  const isNum = cols.map((c) => !!s.money?.includes(c) || s.rows.some((r) => typeof r[c] === "number"));
  const text = (v: Cell, c: number) => latin(v == null || v === "" ? "" : s.money?.includes(c) ? money(Number(v)) : s.dates?.includes(c) ? dmy(String(v)) : typeof v === "number" ? v.toLocaleString("en-IN", { maximumFractionDigits: 3 }) : String(v));
  const head = cols.map((c) => latin(s.head[c]));
  const body = s.rows.map((r) => cols.map((c) => text(r[c], c)));
  const totals = s.total?.length && s.rows.length > 1
    ? cols.map((c, i) => { const all = s.rows.map((r) => r[c]); return i === 0 ? "Total" : s.total!.includes(c) && all.some((v) => typeof v === "number") ? text(all.reduce<number>((a, v) => a + (Number(v) || 0), 0), c) : ""; })
    : null;

  const doc = new PDF({ unit: "mm", format: "a4", orientation: "landscape" });
  const L = 10, W = 277, FS = 8, ROW = 6, LEAD = 3.4, GAP = 3, END = 196;
  // Columns take the width of their longest text; when they do not all fit, the widest ones give way.
  doc.setFontSize(FS);
  doc.setFont("helvetica", "bold");
  const need = cols.map((_, i) => Math.max(doc.getTextWidth(head[i]), totals ? doc.getTextWidth(totals[i]) : 0, 6));
  doc.setFont("helvetica", "normal");
  body.forEach((r) => r.forEach((t, i) => { need[i] = Math.max(need[i], Math.min(70, doc.getTextWidth(t))); }));
  const room = W - GAP * cols.length;
  let cap = Math.max(...need);
  while (cap > 8 && need.reduce((a, n) => a + Math.min(n, cap), 0) > room) cap -= 0.5;
  const fit = need.map((n) => Math.min(n, cap));
  const spare = Math.max(0, room - fit.reduce((a, n) => a + n, 0)) / cols.length;
  const widths = fit.map((n) => n + spare);

  let y = 0;
  const line = (cells: string[], bold = false) => {
    let x = L + GAP / 2;
    cells.forEach((t, i) => {
      if (bold) put(doc, t, x, y, FS, widths[i], isNum[i], true);
      else lines(t, i).forEach((part, k) => put(doc, part, x, y + k * LEAD, FS, widths[i], isNum[i]));
      x += widths[i] + GAP;
    });
  };
  /** A long name runs on to a second line; anything past that is cut with dots. */
  const lines = (t: string, i: number): string[] => {
    doc.setFontSize(FS);
    doc.setFont("helvetica", "normal");
    if (isNum[i] || odd(t) || doc.getTextWidth(t) <= widths[i]) return [t];
    const [first, ...rest] = doc.splitTextToSize(t, widths[i]) as string[];
    return [first, rest.join(" ")];
  };
  const header = () => {
    doc.setFillColor(236, 238, 233);
    doc.rect(L, y - 4.2, W, ROW, "F");
    line(head, true);
    y += ROW;
  };
  put(doc, latin(top.company), L, 14, 13, 180, false, true);
  put(doc, latin(top.title), L, 20, 10, 180, false);
  put(doc, `Date ${dmy(today())}`, L + W - 80, 14, 9, 80, true);
  if (top.sub) put(doc, latin(top.sub), L + W - 130, 20, 9, 130, true);
  y = 30;
  header();
  for (const r of body) {
    if (y > END) { doc.addPage(); y = 16; header(); }
    line(r);
    const tall = r.some((t, i) => lines(t, i).length > 1) ? LEAD : 0;
    doc.setDrawColor(225);
    doc.line(L, y + tall + 1.8, L + W, y + tall + 1.8);
    y += ROW + tall;
  }
  if (totals) { if (y > END) { doc.addPage(); y = 16; header(); } line(totals, true); }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) { doc.setPage(p); doc.setTextColor(120); put(doc, `Page ${p} of ${pages}`, L + W - 60, 204, 8, 60, true); doc.setTextColor(0); }
  return doc;
}

export async function downloadPdf(file: string, sheet: Sheet, top: { company: string; title: string; sub?: string }) {
  const doc = await tablePdf(sheet, top);
  save(doc.output("blob"), file.endsWith(".pdf") ? file : `${file}.pdf`);
}
