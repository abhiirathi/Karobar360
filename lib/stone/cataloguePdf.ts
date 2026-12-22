// The stock catalogue for buyers as a PDF: A4, six stones to a page, each with its photos, number, quality, polish, thickness and quantity.
import type { jsPDF } from "jspdf";
import { dmy, n0, today } from "./calc";
import { latin, put } from "./sheetPdf";
import type { CatItem } from "./stockcatalogue";

export interface CatHead { company: string; line: string; phone: string }

const L = 12, W = 186, GAP = 6, CW = (W - GAP) / 2, CH = 82, PH = 54, TOP = 32, PER = 6;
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

const ink = (d: jsPDF) => d.setTextColor(17, 20, 18), soft = (d: jsPDF) => d.setTextColor(110, 118, 112), green = (d: jsPDF) => d.setTextColor(13, 107, 78);

/** `src` turns a stored photo into an address the browser can load. */
export async function cataloguePdf(items: CatItem[], head: CatHead, src: (p: string) => string, onStep?: (done: number) => void): Promise<{ blob: Blob; unread: number }> {
  const { jsPDF: PDF } = await import("jspdf");
  const doc = new PDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
  let unread = 0;
  const pages = Math.ceil(items.length / PER);

  for (let i = 0; i < items.length; i++) {
    const at = i % PER;
    if (at === 0) {
      if (i) doc.addPage();
      ink(doc); put(doc, latin(head.company), L, 17, 16, 120, false, true);
      soft(doc); if (head.line) put(doc, latin(head.line), L, 23, 9, 120, false);
      green(doc); put(doc, "Stock catalogue", L + W - 62, 16, 11, 62, true, true);
      soft(doc); put(doc, dmy(today()), L + W - 62, 22, 9, 62, true);
      doc.setDrawColor(13, 107, 78); doc.setLineWidth(0.5); doc.line(L, 27, L + W, 27);
      put(doc, "Quantities are approximate and subject to availability when you order.", L, 288, 8, 130, false);
      put(doc, `${head.phone ? `${latin(head.phone)}   ` : ""}${i / PER + 1} / ${pages}`, L + W - 56, 288, 8, 56, true);
    }
    const it = items[i], x = L + (at % 2) * (CW + GAP), y = TOP + Math.floor(at / 2) * (CH + 2);

    // One photo fills the width; two or three sit as a large one with small ones beside it.
    const want = it.photos.slice(0, 3);
    const got: string[] = [];
    const thumbs = want.length > 1, tw = 28, mw = thumbs ? CW - tw - 1.5 : CW;
    const boxes = [[x, y, mw, PH], ...(want.length === 2 ? [[x + mw + 1.5, y, tw, PH]] : want.length === 3 ? [[x + mw + 1.5, y, tw, (PH - 1.5) / 2], [x + mw + 1.5, y + (PH + 1.5) / 2, tw, (PH - 1.5) / 2]] : [])];
    doc.setFillColor(236, 238, 233);
    for (let k = 0; k < boxes.length; k++) {
      const [bx, by, bw, bh] = boxes[k];
      const data = want[k] ? await photo(src(want[k]), bw, bh) : null;
      if (data) { got.push(data); doc.addImage(data, "JPEG", bx, by, bw, bh, undefined, "FAST"); } else { doc.rect(bx, by, bw, bh, "F"); if (want[k]) unread++; }
    }
    if (!got.length) { soft(doc); put(doc, "Photo on request", x + CW / 2 - 14, y + PH / 2, 9, 40, false); }

    const no = it.blockNo ? `Block ${it.blockNo}` : `Lot ${it.lotNo}`;
    ink(doc); put(doc, latin(no), x, y + PH + 6.5, 13, it.blockNo && it.lotNo ? CW - 26 : CW, false, true);
    if (it.blockNo && it.lotNo) { soft(doc); put(doc, latin(`Lot ${it.lotNo}`), x + CW - 25, y + PH + 6.5, 9, 25, true); }
    ink(doc); put(doc, latin(it.quality), x, y + PH + 11.5, 10, CW, false);
    const cell = (label: string, val: string, cx: number, w: number, right: boolean, strong = false) => {
      soft(doc); put(doc, label, cx, y + PH + 16.8, 7.5, w, right);
      if (strong) green(doc); else ink(doc);
      put(doc, latin(val), cx, y + PH + 21.6, strong ? 12 : 10, w, right, true);
    };
    cell("Polish", it.finish || "-", x, 30, false);
    cell("Thickness", it.thicknessMm ? `${it.thicknessMm} mm` : "-", x + 31, 22, false);
    cell("Available", `${n0(it.sqft)} sq ft`, x + 53, CW - 53, true, true);
    onStep?.(i + 1);
  }
  return { blob: doc.output("blob"), unread };
}
