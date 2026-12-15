// Blocks added straight into distribution stock, without a supplier bill.
import { describe, expect, it } from "vitest";
import { blankDirectBlock, directBlockMissing, isDirectBlock, makeDirectBlock } from "@/lib/stone/directblock";
import { blockCost, weightCheck } from "@/lib/stone/calc";
import { scope } from "@/lib/stone/firms";
import { blockInDistribution, flowCounts } from "@/lib/stone/flow";
import { ledgers } from "@/lib/stone/ledger";
import { blockProblems } from "@/lib/stone/required";
import { seed } from "@/lib/stone/seed";

const form = (p = {}) => ({ ...blankDirectBlock("z-9", "f3"), variety: "Katni Beige", l: 200, w: 150, h: 100, ...p });

describe("adding a block directly", () => {
  it("needs only number, quality and size", () => {
    expect(directBlockMissing(form(), [])).toBe("");
    expect(directBlockMissing(form(), ["Z-9"])).toMatch(/already/);
    expect(directBlockMissing(form({ h: 0 }), [])).toMatch(/length, width and height/);
    const b = makeDirectBlock(form(), 2.7);
    expect(b).toMatchObject({ no: "Z-9", status: "godown", firmId: "f3", tonnes: 0, billedTonnes: 8.1, rate: 0 });
    expect(blockProblems(b, { costs: true })).toEqual([]);
    expect(blockCost(b)).toBe(0);
  });
  it("keeps a typed weight and prices per tonne or per CBM", () => {
    expect(makeDirectBlock(form({ tonnes: 8.4, rate: 1000 }), 2.7)).toMatchObject({ tonnes: 8.4, billedTonnes: 0 });
    expect(blockCost(makeDirectBlock(form({ tonnes: 8.4, rate: 1000 }), 2.7))).toBeCloseTo(8400);
    expect(blockCost(makeDirectBlock(form({ rate: 5000, rateBasis: "cbm" }), 2.7))).toBeCloseTo(15000);
  });
  it("is never flagged short against its own estimate", () => {
    expect(weightCheck({ ...makeDirectBlock(form(), 2.7), tonnes: 5 })).toBeNull();
    expect(weightCheck({ ...makeDirectBlock(form(), 2.7), tonnes: 5, supplierId: "s1" })?.flag).toBe("short");
  });
  it("asks for the bill once a supplier is picked", () => {
    const b = { ...makeDirectBlock(form(), 2.7), supplierId: "s1" };
    expect(isDirectBlock(b)).toBe(false);
    expect(blockProblems(b, { costs: true }).map((x) => x.field)).toEqual(expect.arrayContaining(["invoiceNo", "rate"]));
  });
  it("counts in distribution, not at the unit, and is owed to nobody", () => {
    const db = seed();
    const before = flowCounts(db);
    const owed = JSON.stringify(ledgers(db, "supplier").map((l) => l.balance));
    const b = makeDirectBlock(form({ rate: 900 }), 2.7);
    db.blocks.push(b);
    const after = flowCounts(db);
    expect(after.unit.n).toBe(before.unit.n);
    expect(after.dist.blocks).toBe(before.dist.blocks + 1);
    expect(blockInDistribution(b, db.settings)).toBe(true);
    expect(scope(db, "f3").blocks.some((x) => x.id === b.id)).toBe(true);
    expect(scope(db, "f1").blocks.some((x) => x.id === b.id)).toBe(false);
    expect(JSON.stringify(ledgers(db, "supplier").map((l) => l.balance))).toBe(owed);
  });
});
