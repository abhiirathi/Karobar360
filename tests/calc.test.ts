// Block and slab costing: what customers see as cost per tonne and cost per sq ft.
import { describe, expect, it } from "vitest";
import { baseCost, blockCost, cbm, jobCost, lotRate, netFromTruck, perTonne, purchaseValue, theoreticalSlabs, weightCheck, yieldPerTonne } from "@/lib/stone/calc";
import { emptyBlock } from "@/lib/stone/seed";
import { split } from "@/lib/stone/costing";
import type { Block, SawJob, SlabLot } from "@/lib/stone/types";

const block = (o: Partial<Block>): Block => ({ ...emptyBlock(), ...o });

describe("block cost", () => {
  it("measures CBM from cm", () => {
    expect(cbm({ l: 210, w: 140, h: 125 })).toBeCloseTo(3.675, 6);
  });
  it("prices by tonne on the weight received, else the billed weight", () => {
    expect(purchaseValue(block({ rate: 6000, tonnes: 10, billedTonnes: 11 }))).toBe(60000);
    expect(purchaseValue(block({ rate: 6000, tonnes: 0, billedTonnes: 11 }))).toBe(66000);
  });
  it("prices by CBM when the basis is CBM", () => {
    expect(purchaseValue(block({ rateBasis: "cbm", rate: 20000, l: 200, w: 100, h: 100 }))).toBeCloseTo(40000, 6);
  });
  it("adds royalty, DMFT, freight, loading, other and import costs, then the damage share", () => {
    const b = block({ rate: 5000, tonnes: 10, royalty: 3000, dmft: 900, freight: 4000, loading: 500, otherCost: 100, importCost: 0, damageAlloc: 1500 });
    expect(baseCost(b)).toBe(58500);
    expect(blockCost(b)).toBe(60000);
    expect(perTonne(b)).toBe(6000);
  });
  it("cost per tonne is 0, not infinity, before the block is weighed", () => {
    expect(perTonne(block({ rate: 5000, tonnes: 0, billedTonnes: 10 }))).toBe(0);
  });
});

describe("gate weight check", () => {
  it("is quiet within 5%", () => {
    expect(weightCheck({ tonnes: 9.6, billedTonnes: 10 })?.flag).toBeNull();
    expect(weightCheck({ tonnes: 10.5, billedTonnes: 10 })?.flag).toBeNull();
  });
  it("flags short and over beyond 5%", () => {
    expect(weightCheck({ tonnes: 9.4, billedTonnes: 10 })?.flag).toBe("short");
    expect(weightCheck({ tonnes: 10.6, billedTonnes: 10 })?.flag).toBe("over");
  });
  it("waits for both weights", () => {
    expect(weightCheck({ tonnes: 0, billedTonnes: 10 })).toBeNull();
  });
  it("net weight from truck weights in kg", () => {
    expect(netFromTruck(28450, 12300)).toBe(16.15);
    expect(netFromTruck(12000, 12300)).toBe(0);
    expect(netFromTruck(12000, 0)).toBe(0);
  });
});

describe("sawing", () => {
  const job = { power: 1000, blades: 2000, resin: 300, netting: 200, polishing: 1500, labour: 2500, other: 500, sqft: 500 } as SawJob;
  it("adds every sawing cost", () => expect(jobCost(job)).toBe(8000));
  it("yield per tonne and slabs per block", () => {
    expect(yieldPerTonne(job, block({ tonnes: 10 }))).toBe(50);
    expect(yieldPerTonne(job, undefined)).toBe(0);
    expect(theoreticalSlabs(125, 18, 5)).toBe(54);
  });
  it("lot rate is cost per sq ft and 0 for an empty lot", () => {
    expect(lotRate({ cost: 50000, sqft: 1000 } as SlabLot)).toBe(50);
    expect(lotRate({ cost: 50000, sqft: 0 } as SlabLot)).toBe(0);
  });
});

describe("splitting a cost over blocks", () => {
  it("never loses or adds a rupee", () => {
    for (const [total, w] of [[1000, [1, 1, 1]], [99999, [3.3, 7.1, 0.2, 11]], [1, [5, 5]], [500, [0, 0]]] as [number, number[]][]) {
      const out = split(total, w);
      expect(out.reduce((a, x) => a + x, 0)).toBe(Math.round(total));
    }
  });
  it("follows the weights", () => {
    expect(split(1000, [1, 3])).toEqual([250, 750]);
  });
});
