// The measured total of slabs (not perfect rectangles) wins over length × width, and a block's received date stays with its slabs.
import { describe, expect, it } from "vitest";
import { addInward, goodSqft, setLotSqft, tripSqft } from "@/lib/stone/jobout";
import { canSetSqft, shareSqft } from "@/lib/stone/slabs";
import { blockIn } from "@/lib/stone/godowns";
import { emptyBlock, seed } from "@/lib/stone/seed";
import type { Block, Slab } from "@/lib/stone/types";

const L = 294.64, W = 190.5; // 116 × 75 inch
const sum = (xs: Slab[]) => Math.round(xs.reduce((a, s) => a + s.sqft, 0) * 100) / 100;
const trip = (p = {}) => ({ date: "2026-11-06", slabs: 103, sqft: 0, thicknessMm: 18, finish: "Polished", grade: "A" as const, broken: 0, vehicleNo: "", note: "", lotNo: "WM-214", slabL: L, slabW: W, location: "", listRate: 0, ...p });

function withBlock() {
  const db = seed();
  const b: Block = { ...emptyBlock(), id: "wm", no: "WM-214", variety: "Statuario", source: "purchase", date: "2026-10-01", receivedOn: "2026-10-09", tonnes: 20, rate: 1000, status: "processing",
    jw: { workerId: "", sentOn: "2026-10-20", vehicleNo: "", freightOut: 0, basis: "sqft", rate: 10, thicknessMm: 18, finish: "Polished", costs: [], inwards: [], note: "" } };
  db.blocks.push(b);
  return { db, b };
}

describe("total sq ft typed by hand", () => {
  it("comes from the size until a total is typed", () => {
    expect(tripSqft(trip())).toBeCloseTo(6223.26, 0);
    expect(tripSqft(trip({ sqft: 6180.5 }))).toBe(6180.5);
  });
  it("puts the typed total in stock exactly, one record per slab, size kept", () => {
    const { db, b } = withBlock();
    const lot = addInward(db, "wm", trip({ sqft: 6180.5 }))!;
    expect(lot.sqft).toBe(6180.5);
    expect(lot.available).toBe(6180.5);
    expect(lot.slabs).toHaveLength(103);
    expect(sum(lot.slabs!)).toBe(6180.5);
    expect(lot.slabs![0].l).toBe(L);
    expect(goodSqft(b.jw!)).toBe(6180.5);
  });
  it("still works with a total and no size", () => {
    const { db } = withBlock();
    expect(addInward(db, "wm", trip({ slabL: 0, slabW: 0, sqft: 1000 }))!.sqft).toBe(1000);
  });
  it("corrects a lot already in stock, with its trip and its cost", () => {
    const { db, b } = withBlock();
    const lot = addInward(db, "wm", trip())!;
    expect(setLotSqft(db, lot.id, 6000)).toBe(true);
    expect(lot.sqft).toBe(6000);
    expect(b.jw!.inwards[0].sqft).toBe(6000);
    expect(lot.cost).toBe(20 * 1000 + 6000 * 10);
  });
  it("leaves a lot with sold slabs alone", () => {
    const { db } = withBlock();
    const lot = addInward(db, "wm", trip())!;
    lot.slabs![0].status = "sold";
    expect(canSetSqft(lot)).toBe(false);
    expect(setLotSqft(db, lot.id, 6000)).toBe(false);
  });
  it("shares by size and skips broken slabs", () => {
    const mk = (sqft: number, status: Slab["status"] = "stock") => ({ id: String(sqft), no: "", blockId: "", l: 0, w: 0, sqft, grade: "A", status }) as Slab;
    const s = [mk(60), mk(30), mk(50, "broken")];
    shareSqft(s, 80);
    expect(s.map((x) => x.sqft)).toEqual([53.33, 26.67, 50]);
  });
});

describe("when a block came in", () => {
  it("is still known after it is cut", () => {
    const { db, b } = withBlock();
    const lot = addInward(db, "wm", trip())!;
    b.status = "processed";
    expect(blockIn(db.blocks.find((x) => x.id === lot.blockId))).toEqual({ date: "2026-10-09", how: "received" });
  });
  it("falls back to the block's own date, and says so", () => {
    expect(blockIn({ ...emptyBlock(), date: "2026-10-01", source: "purchase" })).toEqual({ date: "2026-10-01", how: "billed" });
    expect(blockIn(undefined)).toBeNull();
  });
});
