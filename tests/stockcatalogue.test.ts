// The PDF catalogue's list: free slab stock and blocks in hand together, block quantity kept at least 15% under the estimate.
import { describe, expect, it } from "vitest";
import { catHead } from "@/lib/stone/cataloguePdf";
import { scope } from "@/lib/stone/firms";
import { DEFAULT_KERF, maxSqftOf } from "@/lib/stone/machines";
import { freeSqft } from "@/lib/stone/reserve";
import { seed } from "@/lib/stone/seed";
import { catalogueStock, offerSqft } from "@/lib/stone/stockcatalogue";

const o = { thicknessMm: 18, finish: "Polished", cutoff: 15 };

describe("PDF catalogue stock", () => {
  it("offers a block at 15% or more under what it can give", () => {
    const b = { l: 260, w: 150, h: 140 }, max = maxSqftOf(260, 150, 140, 18, DEFAULT_KERF);
    const q = offerSqft(b, o);
    expect(max).toBeGreaterThan(1000);
    expect(q).toBeLessThanOrEqual(max * 0.85);
    expect(q).toBeGreaterThan(max * 0.85 - 10);
    expect(offerSqft(b, { ...o, cutoff: 0 })).toBe(q); // never less than 15%
    expect(offerSqft(b, { ...o, cutoff: 25 })).toBeLessThan(q);
    expect(offerSqft({ l: 0, w: 150, h: 140 }, o)).toBe(0);
  });
  it("lists blocks in hand and free lots once each, and no block already cut", () => {
    const db = seed(), { items } = catalogueStock(db, db, o);
    const blocks = items.filter((i) => i.key.startsWith("block:")).map((i) => i.blockNo);
    expect(blocks).toContain("MW-227");
    expect(blocks).toContain("MW-230"); // at the quarry
    for (const b of db.blocks) if (!["godown", "at_mine"].includes(b.status)) expect(blocks).not.toContain(b.no);
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });
  it("puts all slabs first, then the blocks", () => {
    const db = seed(), kinds = catalogueStock(db, db, o).items.map((i) => i.key.split(":")[0]);
    const first = kinds.indexOf("block");
    expect(first).toBeGreaterThan(0);
    expect(kinds.slice(0, first).every((k) => k === "lot")).toBe(true);
    expect(kinds.slice(first).every((k) => k === "block")).toBe(true);
  });
  it("shows only what is free to sell in a lot, with its block's number", () => {
    const db = seed(), { items } = catalogueStock(db, db, o);
    const l = db.lots.find((x) => x.lotNo === "L-118")!, i = items.find((x) => x.lotNo === "L-118")!;
    expect(i).toMatchObject({ blockNo: "JL-RP-552", finish: l.finish, thicknessMm: l.thicknessMm, sqft: Math.floor(freeSqft(l)) });
  });
  it("uses the block's photo for a lot with none, and names blocks with no size", () => {
    const db = seed(), l = db.lots.find((x) => x.lotNo === "L-118")!;
    l.photos = [];
    db.blocks.find((b) => b.id === l.blockId)!.photos = ["file:abc"];
    const w = db.blocks.find((b) => b.no === "MW-227")!;
    w.l = 0;
    const got = catalogueStock(db, db, o);
    expect(got.items.find((x) => x.lotNo === "L-118")!.photos).toEqual(["file:abc"]);
    expect(got.noSize).toEqual(["MW-227"]);
    expect(got.items.some((x) => x.key === `block:${w.id}`)).toBe(false);
  });
});

describe("PDF catalogue contact details", () => {
  const s = { company: "Shyam Marbles", address: "Plot 14, RIICO", city: "Kishangarh", state: "08", pincode: "305801", phone: " 98290 12345 ", logo: undefined };
  it("completes the address once, without repeating what it already says", () => {
    expect(catHead(s)).toMatchObject({ phone: "98290 12345", address: "Plot 14, RIICO, Kishangarh, Rajasthan 305801" });
    expect(catHead({ ...s, address: "Plot 14, Kishangarh, Rajasthan 305801," }).address).toBe("Plot 14, Kishangarh, Rajasthan 305801");
    expect(catHead({ ...s, address: "", city: "", pincode: "" }).address).toBe("");
  });
  it("uses a firm's own logo, else the company's", () => {
    const db = seed(), [a, b] = db.settings.firms!;
    db.settings.logo = "data:company"; a.logo = "data:own";
    expect(scope(db, a.id).settings.logo).toBe("data:own");
    expect(scope(db, b.id).settings.logo).toBe("data:company");
  });
});
