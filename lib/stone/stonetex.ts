// A stone "solid texture": a colour for every point inside a block, so any cut through it (square or leaning)
// shows what a slab face could look like, and the faces of the block and its slabs always agree with each other.
// It is an estimate made from the stone type, its colours and the direction of its veins, never a photo of the
// inside of a real block. Coordinates are in cm: x along the block length, y across its width, z up its height.

import type { StoneType } from "./types";

export type Pattern = "veined" | "network" | "cloudy" | "speckled" | "banded";
/** How the vein sheets lie in the block. */
export type Bedding = "flat" | "along" | "across" | "diag";
export type RGB = [number, number, number];

export interface TexParams {
  seed: number;
  pattern: Pattern;
  bedding: Bedding;
  base: RGB;
  vein: RGB;
  accent: RGB;
  spacing: number; // cm between veins or bands (grain size for speckled stone)
  strength: number; // 0–1, how strong the veins show
}

export const PATTERN_LABEL: Record<Pattern, string> = {
  veined: "Veins in one direction",
  network: "Crossing veins (breccia)",
  cloudy: "Cloudy, few veins",
  speckled: "Speckled grains (granite)",
  banded: "Bands and layers",
};

export const BEDDING_LABEL: Record<Bedding, string> = {
  flat: "Flat layers (veins lie horizontal)",
  along: "Standing, along the length",
  across: "Standing, across the length",
  diag: "Slanting",
};

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const toHex = (c: RGB) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
export const fromHex = hex;

/** A starting look for each stone type; the colours are changed on screen or taken from a block photo. */
export function defaultTex(stone: StoneType, seed: number): TexParams {
  switch (stone) {
    case "granite": return { seed, pattern: "speckled", bedding: "flat", base: hex("#8d8a86"), vein: hex("#2b2a2a"), accent: hex("#c9c3bb"), spacing: 1.2, strength: 0.7 };
    case "sandstone": return { seed, pattern: "banded", bedding: "flat", base: hex("#c9a57c"), vein: hex("#8a6440"), accent: hex("#e2c9a6"), spacing: 9, strength: 0.55 };
    case "onyx": return { seed, pattern: "banded", bedding: "diag", base: hex("#e9dfb4"), vein: hex("#a9874a"), accent: hex("#f6f0d8"), spacing: 6, strength: 0.6 };
    case "quartzite": return { seed, pattern: "veined", bedding: "along", base: hex("#e6e2dc"), vein: hex("#7d7b78"), accent: hex("#cfc8be"), spacing: 14, strength: 0.6 };
    case "other": return { seed, pattern: "cloudy", bedding: "flat", base: hex("#d8d2c8"), vein: hex("#9a9388"), accent: hex("#efebe4"), spacing: 18, strength: 0.4 };
    default: return { seed, pattern: "veined", bedding: "flat", base: hex("#ece9e4"), vein: hex("#6f6c69"), accent: hex("#d9d3ca"), spacing: 22, strength: 0.75 };
  }
}

/** A whole number from any text (block id), for seeding. */
export function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ─── 3D gradient noise (Perlin), seeded ───

function perm(seed: number): Uint8Array {
  const p = new Uint8Array(512);
  const a = Array.from({ length: 256 }, (_, i) => i);
  let s = seed >>> 0 || 1;
  for (let i = 255; i > 0; i--) {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  for (let i = 0; i < 512; i++) p[i] = a[i & 255];
  return p;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function grad(h: number, x: number, y: number, z: number) {
  const g = h & 15, u = g < 8 ? x : y, v = g < 4 ? y : g === 12 || g === 14 ? x : z;
  return ((g & 1) ? -u : u) + ((g & 2) ? -v : v);
}

export function makeNoise(seed: number) {
  const p = perm(seed);
  const noise = (x: number, y: number, z: number) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
    x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
    const u = fade(x), v = fade(y), w = fade(z);
    const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
    return lerp(
      lerp(lerp(grad(p[AA], x, y, z), grad(p[BA], x - 1, y, z), u), lerp(grad(p[AB], x, y - 1, z), grad(p[BB], x - 1, y - 1, z), u), v),
      lerp(lerp(grad(p[AA + 1], x, y, z - 1), grad(p[BA + 1], x - 1, y, z - 1), u), lerp(grad(p[AB + 1], x, y - 1, z - 1), grad(p[BB + 1], x - 1, y - 1, z - 1), u), v),
      w,
    );
  };
  const fbm = (x: number, y: number, z: number, oct = 4) => {
    let s = 0, a = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f, z * f); a *= 0.5; f *= 2.03; }
    return s;
  };
  return { noise, fbm };
}

/** The direction across the vein sheets. */
export const NORMAL: Record<Bedding, [number, number, number]> = { flat: [0, 0, 1], along: [0, 1, 0], across: [1, 0, 0], diag: [0, 0.7071, 0.7071] };

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

/** The colour of the stone at a point (cm). */
export function shader(p: TexParams) {
  const { fbm, noise } = makeNoise(p.seed);
  const n = NORMAL[p.bedding];
  const sp = Math.max(0.3, p.spacing);
  const k = clamp01(p.strength);
  return (x: number, y: number, z: number): RGB => {
    // Large soft clouds, the same for every pattern.
    const cloud = fbm(x / 60 + 11.3, y / 60 + 3.1, z / 60 + 7.7, 3);
    let c = mix(p.base, p.accent, clamp01(0.5 + cloud * 1.1));
    if (p.pattern === "speckled") {
      const g = noise(x / sp, y / sp, z / sp) + 0.35 * noise(x / (sp * 0.45) + 5, y / (sp * 0.45), z / (sp * 0.45));
      if (g > 0.32) c = mix(c, p.vein, clamp01((g - 0.32) * 6) * k + (1 - k) * 0.2);
      else if (g < -0.36) c = mix(c, p.accent, clamp01((-0.36 - g) * 6));
      return c;
    }
    if (p.pattern === "network") {
      const r = Math.abs(fbm(x / sp, y / sp, z / sp, 4));
      const v = 1 - clamp01(r / 0.045);
      return mix(c, p.vein, v * k);
    }
    // Veins and bands follow sheets across the bedding direction, bent by turbulence.
    const d = (x * n[0] + y * n[1] + z * n[2]) / sp;
    const warp = fbm(x / (sp * 2.2), y / (sp * 2.2), z / (sp * 2.2), 4) * (p.pattern === "banded" ? 1.4 : 2.6);
    const s = Math.sin(Math.PI * (d + warp));
    if (p.pattern === "banded") {
      c = mix(c, p.vein, clamp01(0.5 + 0.5 * s) * 0.55 * k);
      return mix(c, p.vein, (1 - clamp01(Math.abs(s) / 0.06)) * 0.5 * k);
    }
    const width = p.pattern === "cloudy" ? 0.05 : 0.11;
    const vein = 1 - clamp01(Math.abs(s) / width);
    // Thinner side veins between the main ones.
    const side = 1 - clamp01(Math.abs(Math.sin(Math.PI * (d * 2.7 + warp * 1.7 + 0.3))) / 0.05);
    const strength = p.pattern === "cloudy" ? 0.45 : 1;
    return mix(c, p.vein, clamp01((vein * 0.9 + side * 0.35) * k * strength));
  };
}

type V3 = [number, number, number];

/**
 * Paints a flat cut through the block into an RGBA buffer: `origin` is the cut's corner, `du` and `dv` its two
 * sides (cm, as vectors). The buffer is pxW × pxH.
 */
export function paintPlane(p: TexParams, origin: V3, du: V3, dv: V3, pxW: number, pxH: number, out?: Uint8ClampedArray): Uint8ClampedArray {
  const buf = out ?? new Uint8ClampedArray(pxW * pxH * 4);
  const f = shader(p);
  for (let j = 0; j < pxH; j++) {
    const v = (j + 0.5) / pxH;
    for (let i = 0; i < pxW; i++) {
      const u = (i + 0.5) / pxW;
      const c = f(origin[0] + du[0] * u + dv[0] * v, origin[1] + du[1] * u + dv[1] * v, origin[2] + du[2] * u + dv[2] * v);
      const o = (j * pxW + i) * 4;
      buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; buf[o + 3] = 255;
    }
  }
  return buf;
}

/**
 * The main colours of a photo: base (most of the stone), vein (the one that stands out most from it) and accent.
 * Plain k-means on a sample of pixels; works on an RGBA buffer.
 */
export function paletteOf(rgba: ArrayLike<number>, every = 7): { base: RGB; vein: RGB; accent: RGB } | null {
  const px: RGB[] = [];
  for (let i = 0; i + 3 < rgba.length; i += 4 * every) if (rgba[i + 3] > 200) px.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
  if (px.length < 30) return null;
  const lum = (c: RGB) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const sorted = [...px].sort((a, b) => lum(a) - lum(b));
  let cs: RGB[] = [sorted[Math.floor(sorted.length * 0.08)], sorted[Math.floor(sorted.length * 0.5)], sorted[Math.floor(sorted.length * 0.92)]];
  let counts = [0, 0, 0];
  for (let it = 0; it < 12; it++) {
    const sum = cs.map(() => [0, 0, 0]);
    counts = [0, 0, 0];
    for (const c of px) {
      let bi = 0, bd = Infinity;
      cs.forEach((m, i) => { const d = (c[0] - m[0]) ** 2 + (c[1] - m[1]) ** 2 + (c[2] - m[2]) ** 2; if (d < bd) { bd = d; bi = i; } });
      sum[bi][0] += c[0]; sum[bi][1] += c[1]; sum[bi][2] += c[2]; counts[bi]++;
    }
    cs = cs.map((m, i) => (counts[i] ? [sum[i][0] / counts[i], sum[i][1] / counts[i], sum[i][2] / counts[i]] as RGB : m));
  }
  const order = [0, 1, 2].sort((a, b) => counts[b] - counts[a]);
  const base = cs[order[0]];
  const far = order.slice(1).sort((a, b) => Math.abs(lum(cs[b]) - lum(base)) - Math.abs(lum(cs[a]) - lum(base)));
  return { base, vein: cs[far[0]], accent: cs[far[1]] };
}
