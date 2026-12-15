// Slabs added straight into depot stock, without a block.
import { describe, expect, it } from "vitest";
import { blankDirect, directMissing, isDirect, lotTonnes, makeDirectLot } from "@/lib/stone/directlot";
import { lotUnit } from "@/lib/stone/costing";
import { scope } from "@/lib/stone/firms";
import { seed } from "@/lib/stone/seed";
import { slabTonnes } from "@/lib/stone/calc";

const form = (p = {}) => ({ ...blankDirect("z-1", "f3"), variety: "Katni Beige", sizes: [{ slabs: 10, l: 280, w: 170 }, { slabs: 3, l: 250, w: 140 }], ...p });
const sum = (xs: { sqft: number }[]) => Math.round(xs.reduce((a, s) => a + s.sqft, 0) * 100) / 100;

describe("adding slabs directly", () => {
  it("makes one record per slab, of several sizes, with no price", () => {
    const l = makeDirectLot(form());
    expect(l).toMatchObject({ lotNo: "Z-1", pieces: 13, site: "depot", firmId: "f3", cost: 0, listRate: 0, blockId: "" });
    expect(l.slabs!.map((s) => s.no).slice(-1)).toEqual(["Z-1/13"]);
    expect(l.slabs!.filter((s) => s.l === 250)).toHaveLength(3);
    expect(l.sqft).toBe(sum(l.slabs!));
    expect(l.available).toBe(l.sqft);
    expect(isDirect(l)).toBe(true);
    expect(lotTonnes(l, l.sqft, 2.7)).toBe(slabTonnes(l.sqft, 18, 2.7));
  });
  it("keeps a typed total, weight and cost exactly", () => {
    const l = makeDirectLot(form({ sqft: 601.37, tonnes: 3.2, costRate: 80 }));
    expect(l.sqft).toBe(601.37);
    expect(lotTonnes(l, 601.37, 2.7)).toBe(3.2);
    expect(lotTonnes(l, 601.37 / 2, 2.7)).toBe(1.6);
    expect(l.cost).toBe(48110);
  });
  it("works with a total and no size, and asks only for what it needs", () => {
    expect(makeDirectLot(form({ sizes: [{ slabs: 7, l: 0, w: 0 }], sqft: 100 })).sqft).toBe(100);
    expect(directMissing(form(), [])).toBe("");
    expect(directMissing(form(), ["Z-1 "])).toMatch(/already/);
    expect(directMissing(form({ sizes: [{ slabs: 7, l: 0, w: 0 }] }), [])).toMatch(/size or the total/);
    expect(directMissing(form({ variety: " " }), [])).toMatch(/quality/);
  });
  it("shows in the depot firm only", () => {
    const db = seed();
    const l = makeDirectLot(form({ costRate: 80 }));
    db.lots.push(l);
    expect(scope(db, "f3").lots.some((x) => x.id === l.id)).toBe(true);
    expect(scope(db, "f1").lots.some((x) => x.id === l.id)).toBe(false);
    expect(lotUnit(db, l)).toBeCloseTo(80, 1);
  });
});
