// Trolley planner: which blocks go on which trolley, and where, so each trolley carries as much as it can.
// Blocks are heavy and are never stacked, so this is a floor layout (rectangles on a rectangle) with a weight
// limit and a height limit. Saw trolleys also keep blocks of a similar height together: the saw travels to the
// tallest block, so a short block beside a tall one wastes saw time.
// Sizes are in cm, weights in tonnes.

export type TrolleyKind = "saw" | "truck";

/** A trolley the company uses: a gang-saw / cutter trolley, or a truck or trailer that carries blocks to job work. */
export interface Trolley {
  id: string;
  name: string;
  kind: TrolleyKind;
  l: number; // usable floor length, cm
  w: number; // usable floor width, cm
  maxH: number; // tallest block it takes, cm (saw clearance or road height); 0 = no limit
  maxT: number; // most weight it carries, tonnes; 0 = no limit
  gap: number; // space kept between two blocks (spacers, wedges, clearance), cm
  note?: string;
}

/** A block to load. */
export interface LoadBlock {
  id: string;
  no: string;
  l: number;
  w: number;
  h: number;
  t: number; // tonnes
}

export interface Placed {
  id: string;
  no: string;
  x: number; // cm from the trolley's front-left corner, along its length
  y: number; // across its width
  l: number; // footprint as placed (turned if `turned`)
  w: number;
  h: number;
  t: number;
  turned: boolean; // turned 90° on the floor
}

export interface Load {
  placed: Placed[];
  tonnes: number;
  area: number; // floor used, cm²
  volume: number; // block volume carried, cm³
  floorPct: number; // of the trolley's floor
  loadPct: number; // of its weight limit (0 when it has none)
  hMin: number;
  hMax: number;
}

export type Why = "long" | "tall" | "heavy" | "size";
export interface Left { block: LoadBlock; why: Why }

export interface Plan {
  loads: Load[];
  left: Left[];
  /** No plan can use fewer trolleys than this (floor area and weight of all the blocks that fit at all). */
  atLeast: number;
}

export interface PlanOpts {
  /** Blocks may be turned 90° on the floor. Default on. */
  turn?: boolean;
  /** Saw trolley: blocks on one trolley stay within this many cm of each other's height. 0 = any. */
  band?: number;
  /** Tries per trolley (orders and shuffles). More is slower and rarely better past a few hundred. */
  tries?: number;
}

export const WHY_LABEL: Record<Why, string> = {
  long: "Longer or wider than the trolley floor",
  tall: "Taller than the trolley allows",
  heavy: "Heavier than the trolley carries",
  size: "Size not entered",
};

/** A trolley with a sensible starting size for the kind picked. */
export const newTrolley = (id: string, kind: TrolleyKind = "saw"): Trolley =>
  kind === "saw"
    ? { id, name: "", kind, l: 350, w: 300, maxH: 200, maxT: 0, gap: 5 }
    : { id, name: "", kind, l: 900, w: 240, maxH: 0, maxT: 30, gap: 10 };

// ─── One trolley floor: MaxRects (best short side fit) ───

type R = { x: number; y: number; w: number; h: number };

class Floor {
  free: R[];
  constructor(public W: number, public H: number) { this.free = [{ x: 0, y: 0, w: W, h: H }]; }

  /** Best spot for a w × h rectangle (and its turned form): the one leaving the smallest short side. */
  find(w: number, h: number, turn: boolean): (R & { turned: boolean }) | null {
    let best: (R & { turned: boolean }) | null = null;
    let bs = Infinity, bl = Infinity;
    const tryFit = (rw: number, rh: number, turned: boolean) => {
      for (const f of this.free) {
        if (rw <= f.w + 1e-9 && rh <= f.h + 1e-9) {
          const s = Math.min(f.w - rw, f.h - rh), l = Math.max(f.w - rw, f.h - rh);
          if (s < bs || (s === bs && l < bl)) { bs = s; bl = l; best = { x: f.x, y: f.y, w: rw, h: rh, turned }; }
        }
      }
    };
    tryFit(w, h, false);
    if (turn && w !== h) tryFit(h, w, true);
    return best;
  }

  place(r: R) {
    const out: R[] = [];
    for (const f of this.free) {
      if (r.x >= f.x + f.w || r.x + r.w <= f.x || r.y >= f.y + f.h || r.y + r.h <= f.y) { out.push(f); continue; }
      if (r.x > f.x) out.push({ x: f.x, y: f.y, w: r.x - f.x, h: f.h });
      if (r.x + r.w < f.x + f.w) out.push({ x: r.x + r.w, y: f.y, w: f.x + f.w - (r.x + r.w), h: f.h });
      if (r.y > f.y) out.push({ x: f.x, y: f.y, w: f.w, h: r.y - f.y });
      if (r.y + r.h < f.y + f.h) out.push({ x: f.x, y: r.y + r.h, w: f.w, h: f.y + f.h - (r.y + r.h) });
    }
    // Drop free rectangles inside another one.
    this.free = out.filter((a, i) => !out.some((b, j) => j !== i && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h && (j < i || a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h)));
  }
}

/** Fits blocks onto one trolley in the order given, skipping any that do not fit or would overload it. */
function fill(tr: Trolley, order: LoadBlock[], turn: boolean): Placed[] {
  // Each block takes its size plus the gap; the floor gets one gap more, so the gap sits only between blocks.
  const g = Math.max(0, tr.gap);
  const floor = new Floor(tr.l + g, tr.w + g);
  const out: Placed[] = [];
  let t = 0;
  for (const b of order) {
    if (tr.maxT > 0 && t + b.t > tr.maxT + 1e-9) continue;
    const spot = floor.find(b.l + g, b.w + g, turn);
    if (!spot) continue;
    floor.place(spot);
    t += b.t;
    out.push({ id: b.id, no: b.no, x: spot.x, y: spot.y, l: spot.w - g, w: spot.h - g, h: b.h, t: b.t, turned: spot.turned });
  }
  return out;
}

const vol = (b: { l: number; w: number; h: number }) => b.l * b.w * b.h;

function summary(tr: Trolley, placed: Placed[]): Load {
  const tonnes = placed.reduce((s, p) => s + p.t, 0);
  const area = placed.reduce((s, p) => s + p.l * p.w, 0);
  const volume = placed.reduce((s, p) => s + vol(p), 0);
  const hs = placed.map((p) => p.h);
  return {
    placed, tonnes, area, volume,
    floorPct: tr.l * tr.w > 0 ? (area / (tr.l * tr.w)) * 100 : 0,
    loadPct: tr.maxT > 0 ? (tonnes / tr.maxT) * 100 : 0,
    hMin: hs.length ? Math.min(...hs) : 0,
    hMax: hs.length ? Math.max(...hs) : 0,
  };
}

/** Small seeded random numbers, so the same blocks always give the same plan. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

const score = (p: Placed[]) => p.reduce((s, b) => s + vol(b), 0) + p.reduce((s, b) => s + b.l * b.w, 0) * 1e-3;

/** Every subset of a few blocks, biggest first: the best load for small batches, not just a good one. */
function exactBest(tr: Trolley, blocks: LoadBlock[], turn: boolean): Placed[] {
  const n = blocks.length;
  const subsets: { mask: number; v: number }[] = [];
  for (let m = 1; m < 1 << n; m++) {
    let v = 0, t = 0;
    for (let i = 0; i < n; i++) if (m & (1 << i)) { v += vol(blocks[i]); t += blocks[i].t; }
    if (tr.maxT > 0 && t > tr.maxT + 1e-9) continue;
    subsets.push({ mask: m, v });
  }
  subsets.sort((a, b) => b.v - a.v);
  const orders = (set: LoadBlock[]) => [
    [...set].sort((a, b) => b.l * b.w - a.l * a.w),
    [...set].sort((a, b) => Math.max(b.l, b.w) - Math.max(a.l, a.w)),
    [...set].sort((a, b) => Math.min(b.l, b.w) - Math.min(a.l, a.w)),
  ];
  for (const { mask } of subsets) {
    const set = blocks.filter((_, i) => mask & (1 << i));
    for (const o of orders(set)) {
      const p = fill(tr, o, turn);
      if (p.length === set.length) return p;
    }
  }
  return [];
}

/** The best single trolley load from these blocks: several orders, then seeded shuffles; exact for 12 or fewer. */
export function bestLoad(tr: Trolley, blocks: LoadBlock[], opts: PlanOpts = {}): Placed[] {
  const turn = opts.turn ?? true;
  if (!blocks.length) return [];
  if (blocks.length <= 12) return exactBest(tr, blocks, turn);
  const orders: LoadBlock[][] = [
    [...blocks].sort((a, b) => vol(b) - vol(a)),
    [...blocks].sort((a, b) => b.l * b.w - a.l * a.w),
    [...blocks].sort((a, b) => Math.max(b.l, b.w) - Math.max(a.l, a.w)),
    [...blocks].sort((a, b) => b.t - a.t),
    [...blocks].sort((a, b) => b.h - a.h),
  ];
  let best: Placed[] = [];
  let bestS = -1;
  const consider = (o: LoadBlock[]) => { const p = fill(tr, o, turn); const s = score(p); if (s > bestS) { bestS = s; best = p; } };
  orders.forEach(consider);
  const rand = rng(blocks.length * 7919 + Math.round(tr.l * 31 + tr.w));
  const tries = opts.tries ?? 160;
  for (let k = 0; k < tries; k++) {
    // Shuffle a good order a little: swap a few neighbours, so big blocks still tend to go first.
    const o = [...orders[k % orders.length]];
    for (let s = 0; s < 1 + Math.floor(rand() * o.length / 2); s++) {
      const i = Math.floor(rand() * o.length), j = Math.min(o.length - 1, i + 1 + Math.floor(rand() * 3));
      [o[i], o[j]] = [o[j], o[i]];
    }
    consider(o);
  }
  return best;
}

/** Why a block can never go on this trolley, or null when it can. */
export function cannotLoad(tr: Trolley, b: LoadBlock, turn = true): Why | null {
  if (!(b.l > 0 && b.w > 0 && b.h > 0)) return "size";
  if (tr.maxH > 0 && b.h > tr.maxH + 1e-9) return "tall";
  if (tr.maxT > 0 && b.t > tr.maxT + 1e-9) return "heavy";
  const fits = (b.l <= tr.l && b.w <= tr.w) || (turn && b.w <= tr.l && b.l <= tr.w);
  return fits ? null : "long";
}

/**
 * Loads all the blocks onto as few trolleys as it can, each trolley as full as it can be: the best load for the
 * first trolley from all the blocks, then the best for the next from what is left, and so on.
 * A saw trolley with a height band only puts blocks of a similar height together.
 */
export function plan(tr: Trolley, blocks: LoadBlock[], opts: PlanOpts = {}): Plan {
  const turn = opts.turn ?? true;
  const left: Left[] = [];
  let rest: LoadBlock[] = [];
  for (const b of blocks) {
    const why = cannotLoad(tr, b, turn);
    if (why) left.push({ block: b, why }); else rest.push(b);
  }
  const area = rest.reduce((s, b) => s + b.l * b.w, 0);
  const tonnes = rest.reduce((s, b) => s + b.t, 0);
  const atLeast = rest.length ? Math.max(1, Math.ceil(area / (tr.l * tr.w) - 1e-9), tr.maxT > 0 ? Math.ceil(tonnes / tr.maxT - 1e-9) : 1) : 0;
  const band = tr.kind === "saw" ? Math.max(0, opts.band ?? 0) : 0;
  const loads: Load[] = [];
  let guard = 0;
  while (rest.length && guard++ < 500) {
    let best: Placed[] = [];
    if (band > 0) {
      // Try a load around each distinct height and keep the fullest.
      const hs = [...new Set(rest.map((b) => b.h))].sort((a, b) => b - a);
      let bestS = -1;
      for (const top of hs) {
        const group = rest.filter((b) => b.h <= top && b.h >= top - band);
        const p = bestLoad(tr, group, { ...opts, tries: Math.min(opts.tries ?? 160, 60) });
        const s = score(p);
        if (s > bestS) { bestS = s; best = p; }
      }
    } else best = bestLoad(tr, rest, opts);
    if (!best.length) break; // cannot happen once cannotLoad passed, but never loop for ever
    const ids = new Set(best.map((p) => p.id));
    rest = rest.filter((b) => !ids.has(b.id));
    loads.push(summary(tr, best));
  }
  // Fullest trolleys first.
  loads.sort((a, b) => b.volume - a.volume);
  return { loads, left, atLeast };
}

/** Checks a load: nothing off the floor, no two blocks closer than the gap, weight and height within limits. */
export function loadOk(tr: Trolley, p: Placed[]): boolean {
  const g = Math.max(0, tr.gap) - 1e-6;
  for (const a of p) {
    if (a.x < -1e-6 || a.y < -1e-6 || a.x + a.l > tr.l + 1e-6 || a.y + a.w > tr.w + 1e-6) return false;
    if (tr.maxH > 0 && a.h > tr.maxH + 1e-6) return false;
  }
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
    const a = p[i], b = p[j];
    const apart = a.x + a.l + g <= b.x || b.x + b.l + g <= a.x || a.y + a.w + g <= b.y || b.y + b.w + g <= a.y;
    if (!apart) return false;
  }
  const t = p.reduce((s, b) => s + b.t, 0);
  return !(tr.maxT > 0 && t > tr.maxT + 1e-6);
}

/** Weight of a block: weighed, else billed, else size × density. */
export const blockTonnes = (b: { l: number; w: number; h: number; tonnes?: number; billedTonnes?: number }, density: number) =>
  b.tonnes || b.billedTonnes || Math.round(((b.l * b.w * b.h) / 1e6) * (density || 2.7) * 100) / 100;
