// Trolley planner, cut planner and find-by-photo: the maths behind the three screens.
import { describe, expect, it } from "vitest";
import { bestLoad, cannotLoad, loadOk, plan, type LoadBlock, type Trolley } from "@/lib/stone/trolley";
import { cut, DEFAULT_CUT } from "@/lib/stone/cutplan";
import { defaultTex, paintPlane, paletteOf, type TexParams } from "@/lib/stone/stonetex";
import { crop, queryOf, rank, stockOf, trim, type Img } from "@/lib/stone/photomatch";

const tr = (x: Partial<Trolley> = {}): Trolley => ({ id: "t", name: "T", kind: "truck", l: 600, w: 240, maxH: 0, maxT: 0, gap: 0, ...x });
const blk = (id: string, l: number, w: number, h = 150, t = 5): LoadBlock => ({ id, no: id, l, w, h, t });

describe("trolley planner", () => {
  it("fits four 300 × 120 blocks exactly on a 600 × 240 floor", () => {
    const p = bestLoad(tr(), [blk("a", 300, 120), blk("b", 300, 120), blk("c", 300, 120), blk("d", 300, 120)]);
    expect(p).toHaveLength(4);
    expect(loadOk(tr(), p)).toBe(true);
  });
  it("turns a block on the floor when that is the only way it fits", () => {
    const t = tr({ l: 300, w: 300 });
    const p = bestLoad(t, [blk("a", 120, 300), blk("b", 300, 120), blk("c", 180, 300)]);
    expect(p.length).toBe(2);
    expect(loadOk(t, p)).toBe(true);
  });
  it("keeps the gap between blocks and never overloads", () => {
    const t = tr({ gap: 10, maxT: 18 });
    const p = bestLoad(t, [blk("a", 295, 115, 150, 6), blk("b", 295, 115, 150, 6), blk("c", 295, 115, 150, 6), blk("d", 295, 115, 150, 6)]);
    expect(loadOk(t, p)).toBe(true);
    expect(p.reduce((s, b) => s + b.t, 0)).toBeLessThanOrEqual(18);
    expect(p).toHaveLength(3);
  });
  it("loads 20 blocks on as few trolleys as the floor and weight allow", () => {
    const sizes = [[280, 140], [240, 120], [200, 150], [310, 110], [180, 120], [260, 130], [220, 100], [300, 140], [190, 160], [250, 120]];
    const blocks = Array.from({ length: 20 }, (_, i) => blk(`B${i}`, sizes[i % 10][0], sizes[i % 10][1], 140 + (i % 5) * 10, 8));
    const t = tr({ l: 900, w: 250, maxT: 32, gap: 5 });
    const pl = plan(t, blocks);
    const placed = pl.loads.flatMap((l) => l.placed.map((p) => p.id));
    expect(new Set(placed).size).toBe(20);
    expect(pl.left).toHaveLength(0);
    for (const l of pl.loads) expect(loadOk(t, l.placed)).toBe(true);
    expect(pl.loads.length).toBeLessThanOrEqual(pl.atLeast + 1);
  });
  it("says why a block cannot go", () => {
    const t = tr({ maxH: 180, maxT: 20 });
    expect(cannotLoad(t, blk("x", 700, 100))).toBe("long");
    expect(cannotLoad(t, blk("x", 300, 100, 200))).toBe("tall");
    expect(cannotLoad(t, blk("x", 300, 100, 150, 25))).toBe("heavy");
    expect(cannotLoad(t, blk("x", 0, 100))).toBe("size");
  });
  it("saw trolley keeps blocks of a similar height together", () => {
    const t: Trolley = { ...tr({ l: 400, w: 300 }), kind: "saw" };
    const blocks = [blk("a", 200, 140, 180), blk("b", 200, 140, 175), blk("c", 200, 140, 120), blk("d", 200, 140, 115)];
    const pl = plan(t, blocks, { band: 15 });
    for (const l of pl.loads) expect(l.hMax - l.hMin).toBeLessThanOrEqual(15);
  });
});

describe("cut planner", () => {
  const base = { ...DEFAULT_CUT, l: 300, w: 180, h: 160 };
  it("a square cut gives every plane as a full slab", () => {
    const r = cut(base);
    expect(r.slabs).toBe(72); // (1800 − 20) / 25 + 1
    expect(r.slabA).toBe(300);
    expect(r.slabB).toBe(160);
    expect(r.sqm).toBeCloseTo(345.6, 1);
    expect(r.tapered).toBe(0);
  });
  it("a 60° cut gives bigger but far fewer slabs", () => {
    const r = cut({ ...base, angle: 60 });
    expect(r.slabs).toBe(30);
    expect(r.slabB).toBeCloseTo(184.75, 1);
    expect(r.sqm).toBeLessThan(cut(base).sqm * 0.55);
    expect(r.tapered).toBeGreaterThan(0);
  });
  it("used, blade and waste add up to the block", () => {
    for (const angle of [90, 75, 60, 45]) {
      const r = cut({ ...base, angle, trimCm: 2 });
      expect(r.usedPct + r.kerfPct + r.wastePct).toBeCloseTo(100, 5);
    }
  });
});

// Synthetic stone photos: each "lot" is a different stone; the buyer's photos are close-ups, mirrored, darker.
function render(p: TexParams, ox: number, w = 120, h = 80): Img {
  return { data: paintPlane(p, [ox, 0, 0], [180, 0, 0], [0, 0, 120], w, h), width: w, height: h };
}
const darker = (img: Img, k: number): Img => ({ ...img, data: Uint8ClampedArray.from(img.data, (v, i) => (i % 4 === 3 ? v : v * k)) });
const mirror = (img: Img): Img => {
  const out = new Uint8ClampedArray(img.data.length);
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) for (let c = 0; c < 4; c++) out[(y * img.width + x) * 4 + c] = img.data[(y * img.width + img.width - 1 - x) * 4 + c];
  return { ...img, data: out };
};

/** A black granite with light flecks, like Black Galaxy; each seed is another piece of it. */
function galaxy(seed: number, w = 192, h = 144): Img {
  let r = seed * 7919;
  const rnd = () => { r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff; return r / 0x7fffffff; };
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = 8 + rnd() * 12; data.set([v + 1, v, v, 255], i * 4); }
  for (let k = 0; k < 260; k++) {
    const x = Math.floor(rnd() * (w - 3)), y = Math.floor(rnd() * (h - 3)), v = 70 + rnd() * 150, s = rnd() < 0.25 ? 3 : rnd() < 0.5 ? 2 : 1;
    for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) data.set([v, v * 0.9, v * 0.78, 255], ((y + dy) * w + x + dx) * 4);
  }
  return { data, width: w, height: h };
}

describe("find by photo", () => {
  const stones: TexParams[] = [
    defaultTex("marble", 1),
    { ...defaultTex("marble", 2), base: [205, 196, 182], vein: [120, 96, 70], spacing: 10 },
    defaultTex("granite", 3),
    { ...defaultTex("granite", 4), base: [120, 60, 55], accent: [190, 120, 110] },
    defaultTex("sandstone", 5),
    { ...defaultTex("marble", 6), pattern: "network", base: [60, 62, 64], vein: [230, 230, 225] },
  ];
  const cands = stones.map((s, i) => ({ item: i, photos: [{ src: `p${i}`, ...stockOf(render(s, 0, 128, 86)) }] }));

  it("finds the right lot from 2–3 buyer close-ups", () => {
    stones.forEach((s, i) => {
      const full = render(s, 40, 160, 110); // another slab of the same block: the stone moved on a little
      const q = [crop(full, 10, 10, 90, 70), darker(crop(full, 50, 30, 100, 70), 0.75), mirror(crop(full, 0, 20, 120, 80))].map(queryOf);
      const hits = rank(q, cands);
      expect(hits[0].item).toBe(i);
    });
  });
  it("says no match, near 0%, for pictures that are not this stone", () => {
    const flat = (r: number, g: number, b: number, w = 192, h = 144): Img => ({ data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => [r, g, b, 255][i % 4]), width: w, height: h });
    // A dark brown screen with two lines of light "text", as in a customer's test.
    const screen = flat(48, 20, 16), px = screen.data as Uint8ClampedArray;
    for (const [y0, y1] of [[56, 66], [84, 94]]) for (let y = y0; y < y1; y++) for (let x = 30; x < 160; x++) if (x % 9 < 4) px.set([235, 220, 210], (y * 192 + x) * 4);
    const pool = [...cands, { item: 9, photos: [{ src: "galaxy", ...stockOf(galaxy(1)) }] }];
    for (const q of [screen, flat(6, 6, 6), flat(30, 90, 200)]) {
      const hits = rank([queryOf(q)], pool);
      expect(hits.every((h) => h.match === "none")).toBe(true);
      expect(hits[0].score).toBeLessThan(0.05);
    }
  });
  it("finds a black granite by its look, and the very slab by its flecks", () => {
    const pool = [...cands, { item: 9, photos: [{ src: "galaxy", ...stockOf(galaxy(1)) }] }];
    const other = rank([queryOf(galaxy(2))], pool)[0]; // another piece of the same stone
    expect(other.item).toBe(9);
    expect(other.match).toBe("close");
    const same = rank([queryOf(darker(crop(galaxy(1), 20, 20, 130, 100), 0.85))], pool)[0];
    expect(same.item).toBe(9);
    expect(same.match).toBe("slab");
  });
  it("cuts a white margin off a product photo", () => {
    const g = galaxy(3), w = g.width + 60, h = g.height + 60;
    const framed = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width * 4; x++) framed[((y + 30) * w + 30) * 4 + x] = g.data[y * g.width * 4 + x];
    const t = trim({ data: framed, width: w, height: h });
    expect([t.width, t.height]).toEqual([g.width - 4, g.height - 4]);
  });
  it("reads the main colours of a photo", () => {
    const pal = paletteOf(render(stones[3], 0).data)!;
    expect(pal.base[0]).toBeGreaterThan(pal.base[2]); // a red granite stays red
  });
});
