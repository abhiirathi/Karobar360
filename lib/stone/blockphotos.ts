// Real photos of a block for the Cut planner. Each photographed face is straightened to its true size, the way the
// veins run through the block is read from the faces, and any cut through the block (square or leaning) is coloured
// by following the veins in from the photographed faces. On a photographed face the picture is the photo itself;
// deeper inside it is an estimate, since nobody can see inside a block.
// Coordinates are in cm, as in stonetex.ts: x along the length, y across the width (the front is y = width), z up.

import type { BlockPhotos, FaceKey, FacePhoto, PhotoPt, WholePhoto } from "./types";
import { makeNoise } from "./stonetex";

export type V3 = [number, number, number];
/** An RGBA picture, as canvas getImageData gives it. */
export type Pic = { data: ArrayLike<number>; w: number; h: number };
export type Dims = { l: number; w: number; h: number };

export const FACES: FaceKey[] = ["front", "top", "right", "left", "back", "bottom"];
export const FACE_LABEL: Record<FaceKey, string> = { front: "Front", top: "Top", right: "Right end", left: "Left end", back: "Back side", bottom: "Bottom" };

/** Each face as seen from outside the block: its top left corner, its side to the right and its side down. */
export function faceGeo(f: FaceKey, d: Dims): { o: V3; du: V3; dv: V3; n: V3 } {
  const { l: L, w: W, h: H } = d;
  switch (f) {
    case "front": return { o: [0, W, H], du: [L, 0, 0], dv: [0, 0, -H], n: [0, 1, 0] };
    case "back": return { o: [L, 0, H], du: [-L, 0, 0], dv: [0, 0, -H], n: [0, -1, 0] };
    case "right": return { o: [L, W, H], du: [0, -W, 0], dv: [0, 0, -H], n: [1, 0, 0] };
    case "left": return { o: [0, 0, H], du: [0, W, 0], dv: [0, 0, -H], n: [-1, 0, 0] };
    case "top": return { o: [0, 0, H], du: [L, 0, 0], dv: [0, W, 0], n: [0, 0, 1] };
    default: return { o: [0, W, 0], du: [L, 0, 0], dv: [0, -W, 0], n: [0, 0, -1] };
  }
}

// ─── The photo of the whole block: its corners, and the faces they enclose ───

export const FULL_QUAD: PhotoPt[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
/** Corner order: back left, back right, front right, front left (all on top), then front left, front right and back, at the ground. */
const RIGHT_START: PhotoPt[] = [[0.3, 0.2], [0.9, 0.28], [0.64, 0.42], [0.08, 0.32], [0.08, 0.78], [0.64, 0.9], [0.9, 0.7]];
export function startCorners(end: "right" | "left"): PhotoPt[] {
  if (end === "right") return RIGHT_START.map(([x, y]) => [x, y]);
  const m = RIGHT_START.map(([x, y]): PhotoPt => [1 - x, y]);
  return [m[1], m[0], m[3], m[2], m[5], m[4], m[6]];
}
/** The faces a whole-block photo shows, as corner numbers (top left, top right, bottom right, bottom left). */
export function wholeFaces(end: "right" | "left", top: boolean): Partial<Record<FaceKey, [number, number, number, number]>> {
  return {
    front: [3, 2, 5, 4],
    ...(end === "right" ? { right: [2, 1, 6, 5] as [number, number, number, number] } : { left: [0, 3, 4, 6] as [number, number, number, number] }),
    ...(top ? { top: [0, 1, 2, 3] as [number, number, number, number] } : {}),
  };
}
/** Corners in use: with the top out of sight, the far top corner of the hidden end is not marked. */
export const cornersUsed = (end: "right" | "left", top: boolean) => [...new Set(Object.values(wholeFaces(end, top)).flat())].sort((a, b) => a - b);

/** Where each face's picture comes from. A photo of the face itself wins over the whole-block photo. */
export function faceSources(p: BlockPhotos | undefined): Partial<Record<FaceKey, FacePhoto>> {
  const out: Partial<Record<FaceKey, FacePhoto>> = {};
  const w: WholePhoto | undefined = p?.whole;
  if (w) for (const [f, c] of Object.entries(wholeFaces(w.end, w.top))) out[f as FaceKey] = { src: w.src, quad: c!.map((i) => w.pts[i]) };
  for (const f of FACES) if (p?.faces?.[f]) out[f] = p.faces[f];
  return out;
}

/** Four corners make a usable face: going round them always turns the same way, and they enclose some area. */
export function quadOk(q: PhotoPt[]): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const x = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(x) < 1e-4) return false;
    if (sign && Math.sign(x) !== sign) return false;
    sign = Math.sign(x);
  }
  return sign > 0;
}

/** Maps the unit square (0,0 top left → 1,1 bottom right) onto four corners, perspective included. */
export function squareTo(q: PhotoPt[]): (u: number, v: number) => PhotoPt {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  return (u, v) => { const w = g * u + h * v + 1; return [(a * u + b * v + x0) / w, (d * u + e * v + y0) / w]; };
}

const IN = 0.015;
/** One face cut out of its photo and straightened to lenU × lenV cm. */
export function straighten(pic: Pic, quad: PhotoPt[], lenU: number, lenV: number, maxPx = 1000): Pic {
  const side = (a: PhotoPt, b: PhotoPt) => Math.hypot((a[0] - b[0]) * pic.w, (a[1] - b[1]) * pic.h);
  const have = Math.max(side(quad[0], quad[1]), side(quad[3], quad[2]), side(quad[0], quad[3]), side(quad[1], quad[2]));
  const k = Math.min(maxPx, Math.max(64, have)) / Math.max(lenU, lenV);
  const w = Math.max(8, Math.round(lenU * k)), h = Math.max(8, Math.round(lenV * k));
  const out = new Uint8ClampedArray(w * h * 4);
  const map = squareTo(quad), s = pic.data, W = pic.w, H = pic.h;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    // A hair inside the marked corners, so a dot that is slightly off brings in no ground or sky.
    const [px, py] = map(IN + (1 - 2 * IN) * (i + 0.5) / w, IN + (1 - 2 * IN) * (j + 0.5) / h);
    const x = Math.max(0, Math.min(W - 1.001, px * W - 0.5)), y = Math.max(0, Math.min(H - 1.001, py * H - 0.5));
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const a = (y0 * W + x0) * 4, b = a + 4, c = a + W * 4, d = c + 4, o = (j * w + i) * 4;
    for (let q = 0; q < 3; q++) out[o + q] = (s[a + q] * (1 - fx) + s[b + q] * fx) * (1 - fy) + (s[c + q] * (1 - fx) + s[d + q] * fx) * fy;
    out[o + 3] = 255;
  }
  return { data: out, w, h };
}

// ─── How the veins run ───

/** The main direction of the lines on a face (right, down) and how clear it is, 0–1. */
export function lineDir(pic: Pic): { dir: [number, number]; clear: number } {
  // Grey, averaged down to about 110 px so that grains and dust do not count as lines.
  const k = Math.max(1, Math.max(pic.w, pic.h) / 110);
  const w = Math.max(6, Math.floor(pic.w / k)), h = Math.max(6, Math.floor(pic.h / k));
  const g = boxDown(pic, w, h);
  const lum = (i: number, j: number) => { const o = (j * w + i) * 3; return 0.299 * g[o] + 0.587 * g[o + 1] + 0.114 * g[o + 2]; };
  let xx = 0, yy = 0, xy = 0;
  const m = Math.max(1, Math.round(Math.min(w, h) * 0.05)); // the rough edge of the face does not count
  for (let j = m; j < h - m; j++) for (let i = m; i < w - m; i++) {
    const dx = lum(i + 1, j) - lum(i - 1, j), dy = lum(i, j + 1) - lum(i, j - 1);
    xx += dx * dx; yy += dy * dy; xy += dx * dy;
  }
  const t = xx + yy;
  if (t < 1e-6) return { dir: [1, 0], clear: 0 };
  const a = 0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2; // across the steepest change = along the lines
  return { dir: [Math.cos(a), Math.sin(a)], clear: Math.sqrt((xx - yy) ** 2 + 4 * xy * xy) / t };
}

/** The direction across the vein sheets, from the lines seen on the faces. Null when the stone has no clear direction. */
export function sheetNormal(lines: { face: FaceKey; dir: [number, number]; clear: number }[], d: Dims): V3 | null {
  const M = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  let best = 0;
  for (const x of lines) {
    best = Math.max(best, x.clear);
    const g = faceGeo(x.face, d), u = norm(g.du), v = norm(g.dv);
    const t: V3 = [u[0] * x.dir[0] + v[0] * x.dir[1], u[1] * x.dir[0] + v[1] * x.dir[1], u[2] * x.dir[0] + v[2] * x.dir[1]];
    const c = x.clear * x.clear;
    // The veins hold every line seen. With one face only, take them to run straight in from it.
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i * 3 + j] += c * (t[i] * t[j] + 0.03 * g.n[i] * g.n[j]);
  }
  if (best < 0.1) return null;
  // Smallest eigenvector of M = largest of (trace − M), by repeated multiplication.
  const tr = M[0] + M[4] + M[8];
  let n: V3 = norm([0.53, 0.61, 0.59]);
  for (let k = 0; k < 400; k++) n = norm([0, 1, 2].map((i) => tr * n[i] - (M[i * 3] * n[0] + M[i * 3 + 1] * n[1] + M[i * 3 + 2] * n[2])) as V3);
  return n;
}

// ─── The block as a solid ───

type Side = { key: FaceKey; o: V3; u: V3; v: V3; n: V3; depth: number; lenU: number; lenV: number; tex: Pic; gain: number; low: Float32Array; lw: number; lh: number; in: V3; guess: boolean; seed: number };
export type Solid = { paint: (origin: V3, du: V3, dv: V3, pxW: number, pxH: number) => Uint8ClampedArray; normal: V3 | null; faces: FaceKey[] };

const CELL = 8; // px between the points where the blend is worked out; only the photo is read for every pixel

export function makeSolid(faces: Partial<Record<FaceKey, Pic>>, d: Dims, seed: number, veins: V3 | "auto" | "none" = "auto"): Solid | null {
  const keys = FACES.filter((f) => faces[f]);
  if (!keys.length) return null;
  const normal = veins === "auto" ? sheetNormal(keys.map((face) => ({ face, ...lineDir(faces[face]!) })), d) : veins === "none" ? null : norm(veins);
  const mean = (p: Pic) => { const m = boxDown(p, 1, 1); return 0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]; };
  const lums = keys.map((k) => Math.max(8, mean(faces[k]!)));
  const avg = lums.reduce((a, b) => a + b, 0) / lums.length;

  const side = (key: FaceKey, tex: Pic, lenU: number, lenV: number, gain: number, guess: boolean): Side => {
    const g = faceGeo(key, d);
    const lw = Math.max(3, Math.round(lenU / 14)), lh = Math.max(3, Math.round(lenV / 14)); // soft clouds of colour, about 14 cm
    // From a point inside, the way to this face that stays within the vein sheets (straight out where they lie along the face).
    let into = g.n;
    if (normal) {
      const c = dot(g.n, normal), k = 1 - smooth(0.78, 0.94, Math.abs(c));
      into = mul([0, 1, 2].map((i) => g.n[i] - k * c * normal[i]) as V3, 1 / (1 - k * c * c));
    }
    return { key, o: g.o, u: norm(g.du), v: norm(g.dv), n: g.n, depth: Math.abs(dot(g.n, [d.l, d.w, d.h])), lenU, lenV, tex, gain, low: boxDown(tex, lw, lh), lw, lh, in: into, guess, seed: seedFor(key) };
  };
  const sides = keys.map((k, i) => {
    const g = faceGeo(k, d);
    // Faces in the sun and in the shade are brought closer together.
    return side(k, faces[k]!, len(g.du), len(g.dv), Math.max(0.75, Math.min(1.35, (avg / lums[i]) ** 0.75)), false);
  });
  // Stone without veins (granite): a direction with no photo borrows the grain of a photographed face.
  if (!normal) for (const [a, b] of [["front", "back"], ["right", "left"], ["top", "bottom"]] as [FaceKey, FaceKey][]) if (!faces[a] && !faces[b]) {
    const s = sides[0];
    sides.push(side(a, s.tex, s.lenU, s.lenV, s.gain, true));
  }

  const { fbm, noise } = makeNoise(seed);
  const real = sides.filter((s) => !s.guess);
  const nS = sides.length;

  const paint: Solid["paint"] = (origin, du, dv, pxW, pxH) => {
    const out = new Uint8ClampedArray(pxW * pxH * 4);
    const m = norm(cross(du, dv));
    const gw = Math.ceil(pxW / CELL) + 1, gh = Math.ceil(pxH / CELL) + 1;
    // Per grid point: soft colour (3), then per side: where to read the photo (x, y) and how much of it to use.
    const F = 3 + nS * 3, grid = new Float32Array(gw * gh * F);
    const soft = new Float64Array(nS), sharp = new Float64Array(nS), X = new Float64Array(nS), Y = new Float64Array(nS);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const a = (i * CELL) / pxW, b = (j * CELL) / pxH;
      const p: V3 = [0, 1, 2].map((k) => origin[k] + du[k] * a + dv[k] * b) as V3;
      // The veins bend a little on their way in: nothing at a photographed face, more towards the middle.
      let near = Infinity;
      for (const s of real) near = Math.min(near, Math.max(0, dot(s.o, s.n) - dot(p, s.n)));
      const bend = Math.min(10, near * 0.2);
      const q: V3 = bend < 0.01 ? p : [
        p[0] + bend * fbm(p[0] / 70 + 3.1, p[1] / 70, p[2] / 70, 2),
        p[1] + bend * fbm(p[0] / 70, p[1] / 70 + 9.7, p[2] / 70, 2),
        p[2] + bend * fbm(p[0] / 70, p[1] / 70, p[2] / 70 + 5.3, 2),
      ];
      let ts = 0, th = 0;
      for (let k = 0; k < nS; k++) {
        const s = sides[k], dist = Math.max(0, dot(s.o, s.n) - dot(p, s.n)) / s.depth;
        const al = dot(m, s.n), pr = 1 / (dist + (s.guess ? 0.4 : 0.02)) ** 2 * (s.guess ? 0.3 : 1);
        const w = (al * al + 0.04) * pr;
        soft[k] = w; ts += w;
        // Where the veins through this point reach that face.
        const away = dot(s.o, s.n) - dot(q, s.n);
        const e: V3 = [q[0] + s.in[0] * away - s.o[0], q[1] + s.in[1] * away - s.o[1], q[2] + s.in[2] * away - s.o[2]];
        const x = dot(e, s.u), y = dot(e, s.v), ox = over(x, s.lenU), oy = over(y, s.lenV);
        // Past the photo's edge it folds back; sliding sideways as it does keeps it from showing as a mirror image.
        X[k] = (x + 0.9 * Math.abs(oy)) / s.lenU; Y[k] = (y + 0.35 * Math.abs(ox)) / s.lenV;
        // Detail comes from the face the cut looks at (a face seen edge-on would only smear), from within its photo,
        // and from one face at a time, in patches, so two faces never show through each other.
        const see = dot(m, s.in) / len(s.in);
        const h = ((see ** 4 + 1e-5) * pr * Math.exp(3 * noise(p[0] / 45 + s.seed, p[1] / 45, p[2] / 45 + s.seed) - Math.hypot(ox, oy) / 25)) ** 3;
        sharp[k] = h; th += h;
      }
      const g = (j * gw + i) * F;
      for (let k = 0; k < nS; k++) {
        const s = sides[k], x = X[k], y = Y[k], hs = sharp[k] / th, w = (soft[k] / ts - hs) * s.gain;
        if (w) { const c = readLow(s, fold(x), fold(y)); grid[g] += c[0] * w; grid[g + 1] += c[1] * w; grid[g + 2] += c[2] * w; }
        grid[g + 3 + k * 3] = x; grid[g + 4 + k * 3] = y; grid[g + 5 + k * 3] = hs;
      }
    }
    const A = new Float64Array(F), B = new Float64Array(F);
    for (let cj = 0; cj < gh - 1; cj++) for (let ci = 0; ci < gw - 1; ci++) {
      const g00 = (cj * gw + ci) * F, g10 = g00 + F, g01 = g00 + gw * F, g11 = g01 + F;
      const use: number[] = [];
      for (let k = 0; k < nS; k++) { const o = 5 + k * 3; if (Math.max(grid[g00 + o], grid[g10 + o], grid[g01 + o], grid[g11 + o]) > 0.004) use.push(k); }
      for (let y = cj * CELL; y < Math.min(pxH, (cj + 1) * CELL); y++) {
        const fy = (y + 0.5 - cj * CELL) / CELL;
        for (let k = 0; k < F; k++) { A[k] = grid[g00 + k] * (1 - fy) + grid[g01 + k] * fy; B[k] = grid[g10 + k] * (1 - fy) + grid[g11 + k] * fy; }
        for (let x = ci * CELL; x < Math.min(pxW, (ci + 1) * CELL); x++) {
          const fx = (x + 0.5 - ci * CELL) / CELL, ix = 1 - fx;
          let r = A[0] * ix + B[0] * fx, gr = A[1] * ix + B[1] * fx, bl = A[2] * ix + B[2] * fx;
          for (const k of use) {
            const o = 3 + k * 3, s = sides[k], t = s.tex, W = t.w, D = t.data;
            const w = (A[o + 2] * ix + B[o + 2] * fx) * s.gain;
            const tx = Math.max(0, Math.min(W - 1.001, fold(A[o] * ix + B[o] * fx) * W - 0.5)), ty = Math.max(0, Math.min(t.h - 1.001, fold(A[o + 1] * ix + B[o + 1] * fx) * t.h - 0.5));
            const x0 = tx | 0, y0 = ty | 0, u = tx - x0, v = ty - y0, a = (y0 * W + x0) * 4, c = a + W * 4;
            const w00 = (1 - u) * (1 - v) * w, w10 = u * (1 - v) * w, w01 = (1 - u) * v * w, w11 = u * v * w;
            r += D[a] * w00 + D[a + 4] * w10 + D[c] * w01 + D[c + 4] * w11;
            gr += D[a + 1] * w00 + D[a + 5] * w10 + D[c + 1] * w01 + D[c + 5] * w11;
            bl += D[a + 2] * w00 + D[a + 6] * w10 + D[c + 2] * w01 + D[c + 6] * w11;
          }
          const o = (y * pxW + x) * 4;
          out[o] = r; out[o + 1] = gr; out[o + 2] = bl; out[o + 3] = 255;
        }
      }
    }
    return out;
  };
  return { paint, normal, faces: keys };
}

// ─── small helpers ───

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const seedFor = (f: FaceKey) => FACES.indexOf(f) * 37.7 + 1.3;
/** Past the edge of a photo it continues as its mirror image. */
const fold = (x: number) => { const t = Math.abs(x) % 2; return t > 1 ? 2 - t : t; };

/** How far x lies outside 0 … size. */
const over = (x: number, size: number) => (x < 0 ? x : x > size ? x - size : 0);

/** A picture averaged down to w × h, RGB. */
function boxDown(p: Pic, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h * 3);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x0 = Math.floor((i * p.w) / w), x1 = Math.max(x0 + 1, Math.floor(((i + 1) * p.w) / w)), y0 = Math.floor((j * p.h) / h), y1 = Math.max(y0 + 1, Math.floor(((j + 1) * p.h) / h));
    let r = 0, g = 0, b = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * p.w + x) * 4; r += p.data[o]; g += p.data[o + 1]; b += p.data[o + 2]; }
    const n = (x1 - x0) * (y1 - y0), o = (j * w + i) * 3;
    out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
  }
  return out;
}

function readLow(s: Side, x: number, y: number): V3 {
  const fx = Math.max(0, Math.min(s.lw - 1.001, x * s.lw - 0.5)), fy = Math.max(0, Math.min(s.lh - 1.001, y * s.lh - 0.5));
  const x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0, a = (y0 * s.lw + x0) * 3, c = a + s.lw * 3, L = s.low;
  return [0, 1, 2].map((k) => (L[a + k] * (1 - u) + L[a + 3 + k] * u) * (1 - v) + (L[c + k] * (1 - u) + L[c + 3 + k] * u) * v) as V3;
}
