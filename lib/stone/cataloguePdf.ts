// The stock catalogue for buyers as a PDF: A4, six stones to a page, each with its photos, number, quality, polish, thickness and quantity.
// Every page has the company's logo and name on top and a contact section with phone and address at the bottom.
import type { jsPDF } from "jspdf";
import { STATES, dmy, n0, today } from "./calc";
import { latin, put } from "./sheetPdf";
import type { CatItem } from "./stockcatalogue";
import type { StoneSettings } from "./types";

export interface CatHead { company: string; city: string; phone: string; address: string; logo?: string }

/** Company details for the catalogue. City, pincode and state are added to the address only when it does not name them already. */
export function catHead(s: Pick<StoneSettings, "company" | "address" | "city" | "state" | "pincode" | "phone" | "logo">): CatHead {
  let address = (s.address ?? "").trim().replace(/[\s,]+$/, "");
  const has = (t: string) => address.toLowerCase().includes(t.toLowerCase());
  const city = (s.city ?? "").trim(), pin = (s.pincode ?? "").trim(), state = STATES[s.state] ?? "";
  if (city && !has(city)) address = [address, city].filter(Boolean).join(", ");
  if (state && address && !has(state)) address += `, ${state}`;
  if (pin && address && !has(pin)) address += ` ${pin}`;
  return { company: s.company, city, phone: (s.phone ?? "").trim(), address, logo: s.logo };
}

const L = 12, W = 186, GAP = 6, CW = (W - GAP) / 2, PH = 50, TOP = 31, PITCH = 78, PER = 6, FOOT = 263;
const PX = 9; // photo pixels per mm: sharp on a phone and in print, small enough for WhatsApp

const load = (src: string) => new Promise<HTMLImageElement | null>((res) => {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => res(img);
  img.onerror = () => res(null);
  img.src = src;
});

/** The photo filling a box of w × h mm, its middle kept. Null when it can't be read. */
async function photo(src: string, w: number, h: number): Promise<string | null> {
  const img = await load(src);
  if (!img?.naturalWidth) return null;
  const c = document.createElement("canvas");
  c.width = Math.round(w * PX); c.height = Math.round(h * PX);
  const g = c.getContext("2d");
  if (!g) return null;
  const k = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight);
  const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = "high";
  g.drawImage(img, (c.width - iw) / 2, (c.height - ih) / 2, iw, ih);
  try { return c.toDataURL("image/jpeg", 0.8); } catch { return null; }
}

/** Splits text over at most `n` lines; the last one is cut with dots by put() if it is still too long. */
function wrap(doc: jsPDF, t: string, size: number, max: number, n: number): string[] {
  doc.setFont("helvetica", "normal"); doc.setFontSize(size);
  const g = /[^\x20-\xFF]/.test(t) ? document.createElement("canvas").getContext("2d") : null;
  if (g) g.font = `${size * 4}px "Nirmala UI", "Noto Sans Devanagari", sans-serif`;
  const width = (s: string) => (g ? (g.measureText(s).width / 4) * (25.4 / 72) : doc.getTextWidth(s));
  const out: string[] = [];
  let cur = "";
  for (const w of t.split(/\s+/)) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && out.length < n - 1 && width(next) > max) { out.push(cur); cur = w; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

const ink = (d: jsPDF) => d.setTextColor(17, 20, 18), soft = (d: jsPDF) => d.setTextColor(110, 118, 112), green = (d: jsPDF) => d.setTextColor(13, 107, 78);

/** `src` turns a stored photo into an address the browser can load. */
export async function cataloguePdf(items: CatItem[], head: CatHead, src: (p: string) => string, onStep?: (done: number) => void): Promise<{ blob: Blob; unread: number }> {
  const { jsPDF: PDF } = await import("jspdf");
  const doc = new PDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
  let unread = 0;
  const pages = Math.ceil(items.length / PER);
  const logo = head.logo ? await load(head.logo) : null;

  const frame = (page: number) => {
    // Top: logo, company and city; "Stock catalogue" and the date on the right.
    let x = L;
    if (logo?.naturalWidth && head.logo) {
      const k = Math.min(42 / logo.naturalWidth, 16 / logo.naturalHeight), w = logo.naturalWidth * k, h = logo.naturalHeight * k;
      doc.addImage(head.logo, head.logo.startsWith("data:image/png") ? "PNG" : "JPEG", L, 8 + (16 - h) / 2, w, h, "logo", "FAST");
      x = L + w + 5;
    }
    const room = L + W - 48 - x;
    ink(doc); put(doc, latin(head.company), x, 16.5, 16, room, false, true);
    soft(doc); put(doc, latin(head.city), x, 22, 9, room, false);
    green(doc); put(doc, "Stock catalogue", L + W - 45, 16, 11, 45, true, true);
    soft(doc); put(doc, dmy(today()), L + W - 45, 22, 9, 45, true);
    doc.setDrawColor(13, 107, 78); doc.setLineWidth(0.5); doc.line(L, 27, L + W, 27);

    // Bottom: contact section.
    doc.setFillColor(231, 242, 236); doc.roundedRect(L, FOOT, W, 21, 2, 2, "F");
    const ax = head.phone ? L + 76 : L + 40, aw = L + W - 5 - ax;
    green(doc); put(doc, "Contact us", L + 5, FOOT + 7, 10, 60, false, true);
    ink(doc); put(doc, latin(head.phone), L + 5, FOOT + 14.5, 14, 64, false, true);
    put(doc, latin(head.company), ax, FOOT + 7, 10, aw, false, true);
    wrap(doc, latin(head.address), 9, aw, 2).forEach((t, i) => put(doc, t, ax, FOOT + 12 + i * 4.2, 9, aw, false));
    soft(doc); put(doc, "Quantities are approximate and subject to availability when you order.", L, 290, 8, 140, false);
    put(doc, `${page} / ${pages}`, L + W - 30, 290, 8, 30, true);
  };

  for (let i = 0; i < items.length; i++) {
    const at = i % PER;
    if (at === 0) { if (i) doc.addPage(); frame(i / PER + 1); }
    const it = items[i], x = L + (at % 2) * (CW + GAP), y = TOP + Math.floor(at / 2) * PITCH;

    // One photo fills the width; two or three sit as a large one with small ones beside it.
    const want = it.photos.slice(0, 3);
    let got = 0;
    const tw = 28, mw = want.length > 1 ? CW - tw - 1.5 : CW;
    const boxes = [[x, y, mw, PH], ...(want.length === 2 ? [[x + mw + 1.5, y, tw, PH]] : want.length === 3 ? [[x + mw + 1.5, y, tw, (PH - 1.5) / 2], [x + mw + 1.5, y + (PH + 1.5) / 2, tw, (PH - 1.5) / 2]] : [])];
    doc.setFillColor(236, 238, 233);
    for (let k = 0; k < boxes.length; k++) {
      const [bx, by, bw, bh] = boxes[k];
      const data = want[k] ? await photo(src(want[k]), bw, bh) : null;
      if (data) { got++; doc.addImage(data, "JPEG", bx, by, bw, bh, undefined, "FAST"); } else { doc.rect(bx, by, bw, bh, "F"); if (want[k]) unread++; }
    }
    if (!got) { soft(doc); put(doc, "Photo on request", x + CW / 2 - 14, y + PH / 2, 9, 40, false); }

    const no = it.blockNo ? `Block ${it.blockNo}` : `Lot ${it.lotNo}`;
    ink(doc); put(doc, latin(no), x, y + PH + 6, 13, it.blockNo && it.lotNo ? CW - 26 : CW, false, true);
    if (it.blockNo && it.lotNo) { soft(doc); put(doc, latin(`Lot ${it.lotNo}`), x + CW - 25, y + PH + 6, 9, 25, true); }
    ink(doc); put(doc, latin(it.quality), x, y + PH + 10.8, 10, CW, false);
    const cell = (label: string, val: string, cx: number, w: number, right: boolean, strong = false) => {
      soft(doc); put(doc, label, cx, y + PH + 15.6, 7.5, w, right);
      if (strong) green(doc); else ink(doc);
      put(doc, latin(val), cx, y + PH + 20.2, strong ? 12 : 10, w, right, true);
    };
    cell("Polish", it.finish || "-", x, 30, false);
    cell("Thickness", it.thicknessMm ? `${it.thicknessMm} mm` : "-", x + 31, 22, false);
    cell("Available", `${n0(it.sqft)} sq ft`, x + 53, CW - 53, true, true);
    onStep?.(i + 1);
  }
  return { blob: doc.output("blob"), unread };
}
