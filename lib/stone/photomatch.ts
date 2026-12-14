// Find by photo: a buyer's 2–3 photos of a slab they liked, matched against the photos of the lots, slabs and
// blocks in stock. Each photo becomes a "fingerprint" of its colours, grain texture and vein direction; the
// stock photos are cut into parts too, because a buyer's photo is often a close-up of one part of a slab.
// It runs on the device (website, installed app and pen drive alike), with no internet and no AI service.
// Works on small RGBA buffers (about 160 px on the long side); the screen does the decoding and resizing.

export type Img = { data: ArrayLike<number>; width: number; height: number };

/** Fingerprint of one image or one part of it. Plain arrays, so it can be cached as JSON. */
export interface Desc {
  L: number[]; // lightness, after stretching (so a darker photo of the same slab still matches)
  a: number[]; // green–red
  b: number[]; // blue–yellow
  j: number[]; // colour, coarse joint
  t: number[]; // grain texture (rotation-free local binary patterns, two scales)
  o: number[]; // vein direction, turned so the strongest direction comes first (rotation-free)
  e: number; // how busy the surface is (edge strength)
}

// ─── colour ───

const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
const fLab = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

function lab(r: number, g: number, b: number): [number, number, number] {
  const R = LIN[r], G = LIN[g], B = LIN[b];
  const x = fLab((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = fLab(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = fLab((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Adds weight to a histogram, shared between the two nearest bins. */
function soft(h: number[], v: number, lo: number, hi: number, w = 1) {
  const n = h.length;
  const p = ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (n - 1);
  const i = Math.floor(p), f = p - i;
  h[i] += w * (1 - f);
  if (i + 1 < n) h[i + 1] += w * f;
}

const norm = (h: number[]) => { const s = h.reduce((a, b) => a + b, 0) || 1; return h.map((v) => v / s); };

// ─── one fingerprint ───

export function describe(img: Img): Desc {
  const { width: W, height: H, data } = img;
  const n = W * H;
  const Ls = new Float32Array(n), As = new Float32Array(n), Bs = new Float32Array(n);
  for (let i = 0; i < n; i++) { const [l, a, b] = lab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); Ls[i] = l; As[i] = a; Bs[i] = b; }
  // Stretch lightness between its 2nd and 98th percentile: light and exposure change, the pattern does not.
  const sorted = Float32Array.from(Ls).sort();
  const lo = sorted[Math.floor(n * 0.02)] ?? 0, hi = sorted[Math.floor(n * 0.98)] ?? 100;
  const span = Math.max(4, hi - lo);
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) g[i] = Math.min(100, Math.max(0, ((Ls[i] - lo) / span) * 100));

  const L = new Array(16).fill(0), a = new Array(16).fill(0), b = new Array(16).fill(0), j = new Array(36).fill(0);
  for (let i = 0; i < n; i++) {
    soft(L, g[i], 0, 100);
    soft(a, As[i], -24, 24);
    soft(b, Bs[i], -16, 40);
    const li = Math.min(3, Math.floor(g[i] / 25)), ai = As[i] < -4 ? 0 : As[i] > 4 ? 2 : 1, bi = Bs[i] < 0 ? 0 : Bs[i] > 12 ? 2 : 1;
    j[li * 9 + ai * 3 + bi] += 1;
  }

  // Grain: rotation-free uniform LBP at full and half size.
  const t = [...lbp(g, W, H), ...lbp(half(g, W, H), Math.floor(W / 2), Math.floor(H / 2))];

  // Vein direction: gradient directions weighted by strength, turned so the strongest comes first.
  const o = new Array(18).fill(0);
  let e = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const k = y * W + x;
    const gx = g[k - W + 1] + 2 * g[k + 1] + g[k + W + 1] - g[k - W - 1] - 2 * g[k - 1] - g[k + W - 1];
    const gy = g[k + W - 1] + 2 * g[k + W] + g[k + W + 1] - g[k - W - 1] - 2 * g[k - W] - g[k - W + 1];
    const m = Math.hypot(gx, gy);
    e += m;
    if (m < 4) continue;
    let ang = Math.atan2(gy, gx);
    if (ang < 0) ang += Math.PI;
    const p = (ang / Math.PI) * 18;
    const i0 = Math.floor(p) % 18, f = p - Math.floor(p);
    o[i0] += m * (1 - f); o[(i0 + 1) % 18] += m * f;
  }
  const top = o.indexOf(Math.max(...o));
  const oTurned = o.map((_, i) => o[(i + top) % 18]);
  return { L: norm(L), a: norm(a), b: norm(b), j: norm(j), t: norm(t), o: norm(oTurned), e: e / Math.max(1, (W - 2) * (H - 2)) / 100 };
}

function half(g: Float32Array, W: number, H: number): Float32Array {
  const w = Math.floor(W / 2), h = Math.floor(H / 2);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = 2 * y * W + 2 * x;
    out[y * w + x] = (g[k] + g[k + 1] + g[k + W] + g[k + W + 1]) / 4;
  }
  return out;
}

/** Rotation-invariant uniform LBP (8 neighbours): 0–8 uniform codes by their number of brighter neighbours, 9 for the rest. */
function lbp(g: Float32Array, W: number, H: number): number[] {
  const h = new Array(10).fill(0);
  const dx = [-1, 0, 1, 1, 1, 0, -1, -1], dy = [-1, -1, -1, 0, 1, 1, 1, 0];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const c = g[y * W + x] + 1.5; // a small margin, so flat stone and photo noise read as flat
    let ones = 0, trans = 0, prev = -1, first = -1;
    for (let k = 0; k < 8; k++) {
      const v = g[(y + dy[k]) * W + x + dx[k]] >= c ? 1 : 0;
      ones += v;
      if (k === 0) first = v; else if (v !== prev) trans++;
      prev = v;
    }
    if (prev !== first) trans++;
    h[trans <= 2 ? ones : 9]++;
  }
  return h;
}

// ─── parts of a photo ───

/** Copies a rectangle out of an image. */
export function crop(img: Img, x: number, y: number, w: number, h: number): Img {
  x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y));
  w = Math.max(1, Math.min(img.width - x, Math.floor(w))); h = Math.max(1, Math.min(img.height - y, Math.floor(h)));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let r = 0; r < h; r++) {
    const s = ((y + r) * img.width + x) * 4;
    for (let c = 0; c < w * 4; c++) out[r * w * 4 + c] = img.data[s + c];
  }
  return { data: out, width: w, height: h };
}

/** Fingerprints of a stock photo: the whole, its four quarters and its middle. */
export function describeStock(img: Img): Desc[] {
  const { width: W, height: H } = img;
  const parts: Img[] = [img, crop(img, 0, 0, W / 2, H / 2), crop(img, W / 2, 0, W / 2, H / 2), crop(img, 0, H / 2, W / 2, H / 2), crop(img, W / 2, H / 2, W / 2, H / 2), crop(img, W * 0.2, H * 0.2, W * 0.6, H * 0.6)];
  return parts.filter((p) => p.width >= 16 && p.height >= 16).map(describe);
}

/** Fingerprints of a buyer's photo: the whole and its middle (edges often show the floor, a hand or a wall). */
export function describeQuery(img: Img): Desc[] {
  const { width: W, height: H } = img;
  return [img, crop(img, W * 0.15, H * 0.15, W * 0.7, H * 0.7)].filter((p) => p.width >= 16 && p.height >= 16).map(describe);
}

// ─── comparing ───

const chi = (x: number[], y: number[]) => { let s = 0; for (let i = 0; i < x.length; i++) { const d = x[i] - y[i], t = x[i] + y[i]; if (t > 0) s += (d * d) / t; } return s / 2; };

/** How alike two fingerprints are, 0 (nothing alike) to 1 (the same). */
export function similarity(p: Desc, q: Desc): number {
  const col = 0.4 * chi(p.L, q.L) + 0.3 * chi(p.a, q.a) + 0.3 * chi(p.b, q.b);
  const d = 0.32 * col + 0.14 * chi(p.j, q.j) + 0.26 * chi(p.t, q.t) + 0.16 * chi(p.o, q.o) + 0.12 * (Math.abs(p.e - q.e) / (p.e + q.e + 1e-6));
  return Math.max(0, 1 - d * 1.6);
}

/** Best match between any part of one photo and any part of another. */
export const best = (qs: Desc[], ps: Desc[]) => { let m = 0; for (const q of qs) for (const p of ps) { const s = similarity(p, q); if (s > m) m = s; } return m; };

/** A small grey map of a photo, for lining the actual pattern up (not just its colours and grain). */
export interface GMap { w: number; h: number; v: number[] }

/** Grey map of an image, `w` px wide, lightness stretched to 0–100. */
export function gmap(img: Img, w = 96): GMap {
  const W = img.width, H = img.height;
  const mw = Math.max(4, Math.min(w, W)), mh = Math.max(4, Math.round((mw * H) / W));
  const v = new Array(mw * mh).fill(0), cnt = new Array(mw * mh).fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const k = Math.min(mh - 1, Math.floor((y * mh) / H)) * mw + Math.min(mw - 1, Math.floor((x * mw) / W));
    v[k] += lab(img.data[i], img.data[i + 1], img.data[i + 2])[0]; cnt[k]++;
  }
  for (let k = 0; k < v.length; k++) v[k] /= cnt[k] || 1;
  const s = [...v].sort((a, b) => a - b);
  const lo = s[Math.floor(s.length * 0.02)], hi = s[Math.floor(s.length * 0.98)];
  const span = Math.max(4, hi - lo);
  return { w: mw, h: mh, v: Array.from(blur(Float64Array.from(v, (x) => Math.min(100, Math.max(0, ((x - lo) / span) * 100))), mw, mh)) };
}

/** A light 3 × 3 blur, so a pattern half a pixel off still lines up. */
function blur(a: Float64Array, w: number, h: number): Float64Array {
  const out = new Float64Array(a.length);
  const k = [1, 2, 1];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy < 0 || yy >= h || xx < 0 || xx >= w) continue;
      const wt = k[dy + 1] * k[dx + 1];
      s += a[yy * w + xx] * wt; n += wt;
    }
    out[y * w + x] = s / n;
  }
  return out;
}

/** Half-size copy of a map (2 × 2 averages), for the quick first pass. */
function down(m: GMap): GMap {
  const w = Math.max(2, Math.floor(m.w / 2)), h = Math.max(2, Math.floor(m.h / 2));
  const v = new Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = 2 * y * m.w + 2 * x;
    v[y * w + x] = (m.v[k] + m.v[k + 1] + m.v[k + m.w] + m.v[k + m.w + 1]) / 4;
  }
  return { w, h, v };
}

/**
 * The buyer's map redrawn at tw × th: as it is (0), mirrored (1), upside down (2) or turned half round (3),
 * and turned a few degrees. Returned with its mean taken off, and its spread.
 */
function template(q: GMap, tw: number, th: number, variant: number, deg = 0): { t: Float64Array; spread: number } {
  const t = new Float64Array(tw * th);
  const a = (deg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const fx = variant === 1 || variant === 3, fy = variant === 2 || variant === 3;
  let sum = 0;
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    // Around the middle, in source pixels.
    let dx = ((x + 0.5) / tw - 0.5) * q.w, dy = ((y + 0.5) / th - 0.5) * q.h;
    if (fx) dx = -dx;
    if (fy) dy = -dy;
    const sx = Math.min(q.w - 1, Math.max(0, q.w / 2 + dx * ca - dy * sa - 0.5));
    const sy = Math.min(q.h - 1, Math.max(0, q.h / 2 + dx * sa + dy * ca - 0.5));
    const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(q.w - 1, x0 + 1), y1 = Math.min(q.h - 1, y0 + 1);
    const u = sx - x0, v = sy - y0;
    const val = (q.v[y0 * q.w + x0] * (1 - u) + q.v[y0 * q.w + x1] * u) * (1 - v) + (q.v[y1 * q.w + x0] * (1 - u) + q.v[y1 * q.w + x1] * u) * v;
    t[y * tw + x] = val; sum += val;
  }
  const m = sum / t.length;
  let spread = 0;
  for (let i = 0; i < t.length; i++) { t[i] -= m; spread += t[i] * t[i]; }
  return { t, spread };
}

/** Normalised correlation of a template with the stock map at one spot. */
function ncc(t: Float64Array, tw: number, th: number, spread: number, s: GMap, ox: number, oy: number): number {
  let sm = 0, sq = 0, dot = 0;
  for (let y = 0; y < th; y++) {
    const r = (oy + y) * s.w + ox, tr = y * tw;
    for (let x = 0; x < tw; x++) { const v = s.v[r + x]; sm += v; sq += v * v; dot += v * t[tr + x]; }
  }
  const sv = sq - (sm * sm) / (tw * th);
  return sv < 1e-6 ? 0 : dot / Math.sqrt(spread * sv);
}

type Cfg = { tw: number; th: number; v: number; ox: number; oy: number; c: number };

/**
 * How well the buyer's photo lines up with some part of a stock photo: the best correlation, 0–1.
 * A quick pass on half-size maps tries every size, position and way round (mirrored: the two slabs of a
 * book-matched pair are mirror images; upside down: slabs stand either way up); the best few are then
 * checked at full size, a little bigger and smaller, and turned a few degrees.
 */
export function lineUp(q: GMap, s: GMap): number {
  const qc = down(q), sc = down(s);
  const per = new Map<string, Cfg>();
  const sizes = [...new Set(Array.from({ length: 12 }, (_, i) => Math.round(sc.w * 0.2 * 1.158 ** i)))].filter((w) => w >= 8 && w <= sc.w);
  for (const tw of sizes) {
    const th = Math.round((tw * qc.h) / qc.w);
    if (th < 5 || th > sc.h) continue;
    for (let v = 0; v < 4; v++) {
      const { t, spread } = template(qc, tw, th, v);
      if (spread < 1e-6) continue;
      const step = tw > 14 ? 2 : 1;
      for (let oy = 0; oy + th <= sc.h; oy += step) for (let ox = 0; ox + tw <= sc.w; ox += step) {
        const c = ncc(t, tw, th, spread, sc, ox, oy);
        const k = `${tw}:${v}`;
        if (!per.has(k) || per.get(k)!.c < c) per.set(k, { tw, th, v, ox, oy, c });
      }
    }
  }
  const top = [...per.values()].sort((a, b) => b.c - a.c).slice(0, 3);
  let bestC = top[0]?.c ?? 0;
  for (const cfg of top) {
    for (const f of [0.94, 1, 1.06]) {
      const tw = Math.round(cfg.tw * 2 * f), th = Math.round(cfg.th * 2 * f);
      if (tw > s.w || th > s.h || tw < 8) continue;
      for (const deg of [-5, 0, 5]) {
        const { t, spread } = template(q, tw, th, cfg.v, deg);
        if (spread < 1e-6) continue;
        const cx = Math.round(cfg.ox * 2 + cfg.tw - tw / 2), cy = Math.round(cfg.oy * 2 + cfg.th - th / 2);
        for (let oy = Math.max(0, cy - 3); oy <= Math.min(s.h - th, cy + 3); oy++) for (let ox = Math.max(0, cx - 3); ox <= Math.min(s.w - tw, cx + 3); ox++) {
          const c = ncc(t, tw, th, spread, s, ox, oy);
          if (c > bestC) bestC = c;
        }
      }
    }
  }
  return Math.max(0, Math.min(1, bestC));
}

export interface Query { desc: Desc[]; map: GMap }

/** A buyer's photo ready for matching. The pattern map leaves out the edges, where a floor, a wall or a hand often shows. */
export const queryOf = (img: Img): Query => ({ desc: describeQuery(img), map: gmap(crop(img, img.width * 0.1, img.height * 0.1, img.width * 0.8, img.height * 0.8), 80) });

/** A stock photo ready for matching. */
export const stockOf = (img: Img) => ({ desc: describeStock(img), map: gmap(img) });

export interface Candidate<T> {
  item: T;
  photos: { src: string; desc: Desc[]; map?: GMap; weight: number }[]; // weight < 1 for weaker evidence (a photo of the rough block)
}

export interface Hit<T> {
  item: T;
  score: number; // 0–1
  per: number[]; // score for each buyer photo
  photo: string; // the stock photo that matched best
  pattern: boolean; // the pattern itself lined up, not only the colours and grain
}

/** How many of the closest lots by colour and grain also get the slower pattern check. */
export const LINE_UP_TOP = 12;

/**
 * Ranks stock by how well it matches every one of the buyer's photos. First colours, grain and vein direction
 * for everything; then, for the closest few, whether the pattern itself lines up. A lot must match all the
 * buyer's photos to rank high: the score leans on the average, and the weakest photo pulls it down.
 */
export function rank<T>(query: Query[], cands: Candidate<T>[]): Hit<T>[] {
  if (!query.length) return [];
  const first = cands.filter((c) => c.photos.length).map((c) => {
    const per = query.map((q) => Math.max(...c.photos.map((p) => best(q.desc, p.desc) * p.weight)));
    return { c, look: per };
  });
  const combine = (per: number[]) => 0.7 * (per.reduce((a, b) => a + b, 0) / per.length) + 0.3 * Math.min(...per);
  first.sort((a, b) => combine(b.look) - combine(a.look));
  return first.map(({ c }, idx) => {
    let photo = c.photos[0].src, top = -1;
    const deep = idx < LINE_UP_TOP;
    const per = query.map((q) => {
      let m = 0;
      for (const p of c.photos) {
        const l = best(q.desc, p.desc);
        const s = (deep && p.map ? 0.5 * l + 0.5 * lineUp(q.map, p.map) : 0.5 * l) * p.weight;
        if (s > m) m = s;
        if (s > top) { top = s; photo = p.src; }
      }
      return m;
    });
    return { item: c.item, score: combine(per), per, photo, pattern: deep };
  }).sort((a, b) => b.score - a.score);
}

export type Strength = "strong" | "possible" | "weak";

/** Plain words for a score, taking the next match into account: a close second means "possible", not "strong". */
export function strength(score: number, next?: number): Strength {
  const gap = next === undefined ? 1 : score - next;
  if (score >= 0.75 && gap >= 0.08) return "strong";
  if (score >= 0.65) return "possible";
  return "weak";
}

export const STRENGTH_LABEL: Record<Strength, string> = { strong: "Strong match", possible: "Possible match", weak: "Weak match" };
