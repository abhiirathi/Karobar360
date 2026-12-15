// Find by photo: a buyer's 1–3 photos of a slab they liked, matched against the photos of the lots, slabs and
// blocks in stock. Two questions are answered separately, because they need different evidence:
//   • Is it the same kind of stone? Colour, contrast, grain and flecks, turned into a chance from 0 to 1. The
//     weights were fitted on photos of 25 polished stones, Black Galaxy photos from the market, and pictures that
//     are not stone at all, so an unrelated picture comes out near 0 instead of "a weak match".
//   • Is it this very slab? The marks themselves must line up (lineUp).
// It runs on the device (website, installed app and pen drive alike), with no internet and no AI service.
// Works on small RGBA buffers (about 192 px on the long side); the screen does the decoding and resizing.

export type Img = { data: ArrayLike<number>; width: number; height: number };

/** Fingerprint of one image or one part of it. Plain arrays, so it can be cached as JSON. */
export interface Desc {
  u: number[]; // lightness (log scale) at the 5, 25, 50, 75 and 95 % points
  a: number[]; // red–green tint at the 5, 50 and 95 % points
  b: number[]; // yellow–blue tint at the 5, 50 and 95 % points
  f: number[]; // tint of the brightest 1 %: the flecks (gold in Black Galaxy, silver in others)
  e: number[]; // strength of the fine grain, two scales
  k: number[]; // are the marks lighter or darker than the stone around them, five scales
  t: number[]; // grain texture (rotation-free local binary patterns, two scales)
  o: number; // 0 no direction (granite) … 1 all veins one way
  p: number; // how much the tint changes from one part of the face to another
}

// ─── colour ───

const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
const fLab = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

/** Keeps sensor noise in very dark stone from looking like a colour. */
const DARK = 0.15;

/** Plain lightness, 0–100. */
const lightness = (r: number, g: number, b: number) => 116 * fLab(0.2126 * LIN[r] + 0.7152 * LIN[g] + 0.0722 * LIN[b]) - 16;

/** Lightness on a log scale and two tints relative to it: a brighter or darker photo only shifts the lightness. */
function planes(img: Img): { u: Float32Array; a: Float32Array; b: Float32Array } {
  const n = img.width * img.height, d = img.data;
  const u = new Float32Array(n), a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const R = LIN[d[i * 4]], G = LIN[d[i * 4 + 1]], B = LIN[d[i * 4 + 2]];
    const x = fLab((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
    const y = fLab(0.2126 * R + 0.7152 * G + 0.0722 * B);
    const z = fLab((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
    u[i] = Math.log(y + DARK); a[i] = (x - y) / (y + DARK); b[i] = (y - z) / (y + DARK);
  }
  return { u, a, b };
}

const at = (sorted: Float32Array, q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
const points = (v: Float32Array, qs: number[]) => { const s = Float32Array.from(v).sort(); return qs.map((q) => at(s, q)); };

/** 3 × 3 average. */
function smooth(g: Float32Array, W: number, H: number): Float32Array {
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0, n = 0;
    for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) { s += g[yy * W + xx]; n++; }
    out[y * W + x] = s / n;
  }
  return out;
}

/** Average of `v` over an 8 × 8 grid, with any even slope taken off (light falling off across a slab is not the stone). */
function patches(v: Float32Array, W: number, H: number): number {
  const N = 8, s = new Float64Array(N * N), c = new Float64Array(N * N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = Math.floor((y * N) / H) * N + Math.floor((x * N) / W); s[k] += v[y * W + x]; c[k]++; }
  let m = 0, mx = 0, my = 0, xx = 0;
  for (let k = 0; k < N * N; k++) { s[k] /= c[k] || 1; m += s[k] / (N * N); }
  for (let k = 0; k < N * N; k++) { const x = (k % N) - 3.5, y = Math.floor(k / N) - 3.5; mx += (s[k] - m) * x; my += (s[k] - m) * y; xx += x * x; }
  let e = 0;
  for (let k = 0; k < N * N; k++) { const x = (k % N) - 3.5, y = Math.floor(k / N) - 3.5, r = s[k] - m - (mx / xx) * x - (my / xx) * y; e += r * r; }
  return e / (N * N);
}

// ─── one fingerprint ───

export function describe(img: Img): Desc {
  const { width: W, height: H } = img;
  const { u, a, b } = planes(img);
  const n = W * H;
  const us = Float32Array.from(u).sort();

  let fa = 0, fb = 0, fn = 0;
  const bright = at(us, 0.99);
  for (let i = 0; i < n; i++) if (u[i] >= bright) { fa += a[i]; fb += b[i]; fn++; }

  // Fine detail at five scales: how strong it is, and whether it is light on dark or dark on light.
  const e: number[] = [], k: number[] = [];
  let g: Float32Array = u, w = W, h = H;
  for (let s = 0; s < 5; s++) {
    const lo = smooth(g, w, h);
    let m = 0, v = 0, c3 = 0;
    for (let i = 0; i < g.length; i++) m += (g[i] - lo[i]) / g.length;
    for (let i = 0; i < g.length; i++) { const d = g[i] - lo[i] - m; v += (d * d) / g.length; c3 += (d * d * d) / g.length; }
    const sd = Math.sqrt(v);
    if (s < 2) e.push(Math.log(sd + 0.004));
    k.push(Math.tanh(c3 / (sd ** 3 + 1e-9) / 3));
    if (w >= 8 && h >= 8) { g = half(lo, w, h); w = Math.floor(w / 2); h = Math.floor(h / 2); } else g = lo;
  }

  // Grain: rotation-free uniform LBP at full and half size, on lightness stretched to 0–100.
  const l = at(us, 0.02), span = Math.max(0.04, at(us, 0.98) - l);
  const st = u.map((v) => Math.min(100, Math.max(0, ((v - l) / span) * 100)));
  const t = [...share(lbp(st, W, H)), ...share(lbp(half(st, W, H), Math.floor(W / 2), Math.floor(H / 2)))];

  // One direction or none: veins run one way, granite does not.
  const q = smooth(smooth(u, W, H), W, H);
  let A = 0, B = 0, C = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const gx = q[i - W + 1] + 2 * q[i + 1] + q[i + W + 1] - q[i - W - 1] - 2 * q[i - 1] - q[i + W - 1];
    const gy = q[i + W - 1] + 2 * q[i + W] + q[i + W + 1] - q[i - W - 1] - 2 * q[i - W] - q[i - W + 1];
    A += gx * gx; B += gy * gy; C += gx * gy;
  }
  return {
    u: [0.05, 0.25, 0.5, 0.75, 0.95].map((x) => at(us, x)), a: points(a, [0.05, 0.5, 0.95]), b: points(b, [0.05, 0.5, 0.95]),
    f: [fa / (fn || 1), fb / (fn || 1)], e, k, t,
    o: Math.hypot(A - B, 2 * C) / (A + B + 1e-9),
    p: Math.log(Math.sqrt(patches(a, W, H) + patches(b, W, H)) + 0.004),
  };
}

const share = (h: number[]) => { const s = h.reduce((x, y) => x + y, 0) || 1; return h.map((v) => v / s); };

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
    const c = g[y * W + x] + 3; // a small margin, so flat stone and photo noise read as flat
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

/** Cuts plain white borders off a product photo: the margin is not stone. */
export function trim(img: Img): Img {
  const { width: W, height: H, data } = img;
  const white = (x: number, y: number) => { const i = (y * W + x) * 4; return data[i] >= 225 && data[i + 1] >= 225 && data[i + 2] >= 225 && Math.max(abs(data[i] - data[i + 1]), abs(data[i + 1] - data[i + 2])) <= 10; };
  let t = 0, b = H, l = 0, r = W;
  // A line is margin when nearly all of it is the same near-white; white marble has veins and shading, and keeps its edge.
  const plain = (n: number, px: (k: number) => [number, number]) => {
    let ok = 0, lo = 255, hi = 0;
    for (let k = 0; k < n; k++) { const [x, y] = px(k); if (white(x, y)) { ok++; const v = data[(y * W + x) * 4 + 1]; if (v < lo) lo = v; if (v > hi) hi = v; } }
    return ok > n * 0.97 && hi - lo <= 8;
  };
  while (t < H * 0.35 && plain(W, (k) => [k, t])) t++;
  while (H - b < H * 0.35 && plain(W, (k) => [k, b - 1])) b--;
  while (l < W * 0.35 && plain(b - t, (k) => [l, t + k])) l++;
  while (W - r < W * 0.35 && plain(b - t, (k) => [r - 1, t + k])) r--;
  if (!t && !l && b === H && r === W) return img;
  // Two pixels more: the edge of the stone is blended with the white.
  return crop(img, l + 2, t + 2, r - l - 4, b - t - 4);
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

const abs = Math.abs;
const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;

/** How far two fingerprints are from each other, one number for each kind of evidence. */
export function distances(p: Desc, q: Desc): number[] {
  const du = p.u.map((v, i) => v - q.u[i]);
  const spread = (x: number[], y: number[]) => [x[1] - x[0] - y[1] + y[0], x[2] - x[1] - y[2] + y[1]];
  return [
    abs(du[2]), // brighter or darker overall: mostly the light, so it counts little
    mean(du.map((v) => abs(v - du[2]))), // contrast
    Math.hypot(p.a[1] - q.a[1], p.b[1] - q.b[1]), // colour of the stone
    mean([...spread(p.a, q.a), ...spread(p.b, q.b)].map(abs)), // how much the colour varies
    mean(p.e.map((v, i) => abs(v - q.e[i]))), // fine grain
    mean(p.k.map((v, i) => abs(v - q.k[i]))), // light flecks or dark ones
    Math.hypot(p.f[0] - q.f[0], p.f[1] - q.f[1]), // colour of the flecks
    abs(p.o - q.o), // veins or none
    abs(p.p - q.p), // even or patchy
    p.t.reduce((s, v, i) => s + (v - q.t[i]) ** 2 / (v + q.t[i] + 1e-9), 0) / 4, // texture
  ];
}

// Fitted on the photo set described at the top. SMALL weighs small differences, LARGE rules a stone out on one big
// difference (a brown picture is never a black granite, whatever its texture).
const UNIT = [0.5, 0.15, 0.12, 0.1, 0.8, 0.5, 0.2, 0.4, 0.8, 0.15];
const START = 6.72;
const SMALL = [1.51, 7.79, 5.29, 1.25, 0, 3.45, 3.34, 5.63, 0.91, 6.79];
const LARGE = [0.59, 0.24, 0.34, 0, 0.22, 0.16, 0, 1.2, 0.21, 0.06];

/** The chance that two photos show the same kind of stone, 0–1. */
export function similarity(p: Desc, q: Desc): number {
  const z = distances(p, q).reduce((s, d, i) => s - SMALL[i] * Math.sqrt(d) - LARGE[i] * Math.min(d / UNIT[i], 3) ** 2, START);
  return 1 / (1 + Math.exp(-z));
}

/** Best match between any part of one photo and any part of another. */
export const best = (qs: Desc[], ps: Desc[]) => { let m = 0; for (const q of qs) for (const p of ps) { const s = similarity(p, q); if (s > m) m = s; } return m; };

/** A small grey map of a photo, for lining the actual pattern up (not just its colours and grain). */
export interface GMap { w: number; h: number; v: number[] }

/** Grey map of an image, `w` px wide, lightness stretched to 0–100, with slow changes (shade, a reflection) taken off. */
export function gmap(img: Img, w = 96): GMap {
  const W = img.width, H = img.height;
  const mw = Math.max(4, Math.min(w, W)), mh = Math.max(4, Math.round((mw * H) / W));
  const v = new Array(mw * mh).fill(0), cnt = new Array(mw * mh).fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const k = Math.min(mh - 1, Math.floor((y * mh) / H)) * mw + Math.min(mw - 1, Math.floor((x * mw) / W));
    v[k] += lightness(img.data[i], img.data[i + 1], img.data[i + 2]); cnt[k]++;
  }
  for (let k = 0; k < v.length; k++) v[k] /= cnt[k] || 1;
  const s = [...v].sort((a, b) => a - b);
  const lo = s[Math.floor(s.length * 0.02)], hi = s[Math.floor(s.length * 0.98)];
  const span = Math.max(4, hi - lo);
  return { w: mw, h: mh, v: marksOnly(blur(Float64Array.from(v, (x) => Math.min(100, Math.max(0, ((x - lo) / span) * 100))), mw, mh), mw, mh) };
}

/**
 * Takes the average of the area around each point off it. Without this, two photos with the light falling the same
 * way "line up" although the marks in the stone are different.
 */
function marksOnly(v: Float64Array, w: number, h: number): number[] {
  const r = Math.max(2, Math.round(w / 8)), W = w + 1;
  const sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sum[(y + 1) * W + x + 1] = v[y * w + x] + sum[y * W + x + 1] + sum[(y + 1) * W + x] - sum[y * W + x];
  return Array.from(v, (val, i) => {
    const x = i % w, y = Math.floor(i / w);
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    return val - (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
  });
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

/** A map with running totals, so the average and spread under any window are read off at once. */
interface Field { w: number; h: number; v: Float64Array; s1: Float64Array; s2: Float64Array }
function field(m: GMap): Field {
  const { w, h } = m, W = w + 1;
  const v = Float64Array.from(m.v), s1 = new Float64Array(W * (h + 1)), s2 = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = (y + 1) * W + x + 1, val = v[y * w + x];
    s1[k] = val + s1[k - 1] + s1[k - W] - s1[k - W - 1];
    s2[k] = val * val + s2[k - 1] + s2[k - W] - s2[k - W - 1];
  }
  return { w, h, v, s1, s2 };
}

/** Normalised correlation of a template with the stock map at one spot. */
function ncc(t: Float64Array, tw: number, th: number, spread: number, s: Field, ox: number, oy: number): number {
  const W = s.w + 1, a = oy * W + ox, b = a + tw, c = (oy + th) * W + ox, d = c + tw;
  const sm = s.s1[d] - s.s1[b] - s.s1[c] + s.s1[a];
  const sv = s.s2[d] - s.s2[b] - s.s2[c] + s.s2[a] - (sm * sm) / (tw * th);
  if (sv < 1e-6) return 0;
  const v = s.v;
  let dot = 0;
  for (let y = 0, i = 0; y < th; y++) for (let x = 0, r = (oy + y) * s.w + ox; x < tw; x++) dot += v[r++] * t[i++];
  return dot / Math.sqrt(spread * sv);
}

type Cfg = { tw: number; th: number; v: number; ox: number; oy: number; c: number };

/**
 * How well the buyer's photo lines up with some part of a stock photo: the best correlation, 0–1.
 * A quick pass on half-size maps tries every size, position and way round (mirrored: the two slabs of a
 * book-matched pair are mirror images; upside down: slabs stand either way up); the best few are then
 * checked at full size, a little bigger and smaller, and turned a few degrees.
 */
export function lineUp(q: GMap, s: GMap): number {
  const qc = down(q), sc = field(down(s)), sf = field(s);
  const per = new Map<string, Cfg>();
  const sizes = [...new Set(Array.from({ length: 24 }, (_, i) => Math.round(sc.w * 0.2 * 1.075 ** i)))].filter((w) => w >= 8 && w <= sc.w);
  for (const tw of sizes) {
    const th = Math.round((tw * qc.h) / qc.w);
    if (th < 5 || th > sc.h) continue;
    for (let v = 0; v < 4; v++) {
      const { t, spread } = template(qc, tw, th, v);
      if (spread < 1e-6) continue;
      for (let oy = 0; oy + th <= sc.h; oy++) for (let ox = 0; ox + tw <= sc.w; ox++) {
        const c = ncc(t, tw, th, spread, sc, ox, oy);
        const k = `${tw}:${v}`;
        if (!per.has(k) || per.get(k)!.c < c) per.set(k, { tw, th, v, ox, oy, c });
      }
    }
  }
  const top = [...per.values()].sort((a, b) => b.c - a.c).slice(0, 8);
  let bestC = top[0]?.c ?? 0;
  for (const cfg of top) {
    for (const f of [0.97, 1, 1.03]) {
      const tw = Math.round(cfg.tw * 2 * f), th = Math.round(cfg.th * 2 * f);
      if (tw > s.w || th > s.h || tw < 8) continue;
      for (const deg of [-5, 0, 5]) {
        const { t, spread } = template(q, tw, th, cfg.v, deg);
        if (spread < 1e-6) continue;
        const cx = Math.round(cfg.ox * 2 + cfg.tw - tw / 2), cy = Math.round(cfg.oy * 2 + cfg.th - th / 2);
        for (let oy = Math.max(0, cy - 3); oy <= Math.min(s.h - th, cy + 3); oy++) for (let ox = Math.max(0, cx - 3); ox <= Math.min(s.w - tw, cx + 3); ox++) {
          const c = ncc(t, tw, th, spread, sf, ox, oy);
          if (c > bestC) bestC = c;
        }
      }
    }
  }
  return Math.max(0, Math.min(1, bestC));
}

export interface Query { desc: Desc[]; map: GMap }

/** A buyer's photo ready for matching. The pattern map leaves out the edges, where a floor, a wall or a hand often shows. */
export const queryOf = (photo: Img): Query => {
  const img = trim(photo);
  return { desc: describeQuery(img), map: gmap(crop(img, img.width * 0.1, img.height * 0.1, img.width * 0.8, img.height * 0.8), 80) };
};

/** A stock photo ready for matching. */
export const stockOf = (photo: Img) => { const img = trim(photo); return { desc: describeStock(img), map: gmap(img) }; };

export interface Candidate<T> {
  item: T;
  photos: { src: string; desc: Desc[]; map?: GMap }[];
}

/** slab: the marks line up, so it is this slab or its neighbour. close: the stone looks very alike. similar: somewhat alike, check by eye. none: not a match. */
export type Match = "slab" | "close" | "similar" | "none";

export interface Hit<T> {
  item: T;
  score: number; // 0–1
  per: number[]; // score for each buyer photo
  photo: string; // the stock photo that matched best
  match: Match;
}

/** From this score the stone looks very alike. Look-alike varieties (two black granites) can still reach it. */
export const CLOSE = 0.7;
/** Below this there is no match: unrelated pictures reach it only rarely, stone of the same kind nearly always does. */
export const NO_MATCH = 0.35;
/** The marks line up. Photos of two different pieces of the same stone stay below (0.6 at most). */
export const SAME_SLAB = 0.65;
/** How many of the likeliest lots also get the slower check of the marks. */
export const LINE_UP_TOP = 12;

/**
 * Ranks stock by how well it matches every one of the buyer's photos. First the kind of stone, for everything; then,
 * for the likeliest, whether the marks themselves line up, which can only raise a match: granite flecks and veins
 * differ from slab to slab, so marks that do not line up say nothing against the stone. The score leans on the
 * average over the buyer's photos, and the weakest photo pulls it down.
 */
export function rank<T>(query: Query[], cands: Candidate<T>[]): Hit<T>[] {
  if (!query.length) return [];
  const combine = (per: number[]) => 0.7 * mean(per) + 0.3 * Math.min(...per);
  const hits = cands.filter((c) => c.photos.length).map((c) => {
    let photo = c.photos[0].src, top = -1;
    const look = c.photos.map((p) => query.map((q) => best(q.desc, p.desc)));
    look.forEach((l, i) => { const m = Math.max(...l); if (m > top) { top = m; photo = c.photos[i].src; } });
    const per = query.map((_, k) => Math.max(...look.map((l) => l[k])));
    return { c, look, per, photo, score: combine(per) };
  }).sort((a, b) => b.score - a.score);
  const out = hits.map(({ c, look, per, photo, score }, idx): Hit<T> => {
    if (score < NO_MATCH) return { item: c.item, score, per, photo, match: "none" };
    if (idx < LINE_UP_TOP) {
      let top = 0;
      const lined = [...per];
      query.forEach((q, k) => c.photos.forEach((p, i) => {
        if (!p.map || look[i][k] < NO_MATCH) return;
        const l = lineUp(q.map, p.map);
        if (l < SAME_SLAB) return;
        lined[k] = Math.max(lined[k], l);
        if (l > top) { top = l; photo = p.src; }
      }));
      if (top) return { item: c.item, score: combine(lined), per: lined, photo, match: "slab" };
    }
    return { item: c.item, score, per, photo, match: score >= CLOSE ? "close" : "similar" };
  });
  return out.sort((a, b) => Number(b.match === "slab") - Number(a.match === "slab") || b.score - a.score);
}

export const MATCH_LABEL: Record<Exclude<Match, "none">, string> = { slab: "Same slab pattern", close: "Close match", similar: "Similar look" };
