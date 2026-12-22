"use client";
// Search by photo on the marketplace: the same matching as Inventory → Find by photo, on photos of listed stock.
// Runs in the buyer's browser; their photo is never uploaded.
import { queryOf, rank, stockOf, type Candidate, type Img, type Match } from "@/lib/stone/photomatch";
import type { Listing } from "@/lib/market/types";
import { at } from "@/lib/market/stones";

const SIDE = 192;
async function pixels(src: string): Promise<Img> {
  const i = new Image();
  i.decoding = "async";
  await new Promise((ok, no) => { i.onload = ok; i.onerror = no; i.src = src; });
  const k = Math.min(1, SIDE / Math.max(i.naturalWidth, i.naturalHeight)), w = Math.max(8, Math.round(i.naturalWidth * k)), h = Math.max(8, Math.round(i.naturalHeight * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high"; g.drawImage(i, 0, 0, w, h);
  return { data: g.getImageData(0, 0, w, h).data, width: w, height: h };
}
const seen = new Map<string, ReturnType<typeof stockOf> & { tone: number[] }>();
/** Average colour, and how far apart two of them are. Used only when nothing matches, to show stones of the same colour. */
const toneOf = (p: Img) => { const s = [0, 0, 0]; for (let i = 0; i < p.data.length; i += 4) for (let c = 0; c < 3; c++) s[c] += p.data[i + c]; return s.map((v) => (v * 4) / p.data.length); };
const apart = (a: number[], b: number[]) => { const l = (x: number[]) => (x[0] + x[1] + x[2]) / 3; return Math.abs(l(a) - l(b)) + 1.6 * (Math.abs(a[0] - a[1] - b[0] + b[1]) + Math.abs(a[1] - a[2] - b[1] + b[2])); };

export async function matchPhoto(file: File, listings: Listing[], tick: (done: number, all: number) => void): Promise<Map<string, { score: number; match: Match }>> {
  const url = URL.createObjectURL(file);
  try {
    const mine = await pixels(url), q = queryOf(mine), tone = toneOf(mine), gap = new Map<Listing, number>();
    const jobs = listings.filter((x) => x.photos.length).slice(0, 400).map((x) => ({ x, src: x.photos.slice(0, 2) }));
    const cands: Candidate<Listing>[] = [];
    let n = 0, i = 0;
    const worker = async () => {
      while (i < jobs.length) {
        const j = jobs[i++], photos: Candidate<Listing>["photos"] = [];
        for (const s of j.src) {
          try { let d = seen.get(s); if (!d) { const p = await pixels(s.startsWith("/market/stones/") ? s.replace(".webp", "-s.webp") : at(s, 360)); d = { ...stockOf(p), tone: toneOf(p) }; seen.set(s, d); } photos.push({ src: s, ...d }); gap.set(j.x, Math.min(gap.get(j.x) ?? 1e9, apart(tone, d.tone))); } catch { /* a photo that does not load is left out */ }
        }
        if (photos.length) cands.push({ item: j.x, photos });
        tick(++n, jobs.length);
        if (n % 4 === 0) await new Promise((f) => setTimeout(f, 0));
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    // With no real match, up to six of the nearest colour are shown (as "none", so the page says so) rather than an empty list.
    const all = rank([q], cands), good = all.filter((h) => h.match !== "none");
    const near = all.map((h) => ({ ...h, score: -(gap.get(h.item) ?? 1e9) })).filter((h) => h.score > -70).sort((a, b) => b.score - a.score).slice(0, 6);
    return new Map((good.length ? good : near).map((h) => [`${h.item.yard}/${h.item.id}`, { score: h.score, match: h.match }]));
  } finally { URL.revokeObjectURL(url); }
}
