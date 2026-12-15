// Alias names of blocks and lots, and no limit on the size of a block.
import { describe, expect, it } from "vitest";
import { cleanAliases, knownAliases, lotAliases } from "@/lib/stone/aliases";
import { blockProblems } from "@/lib/stone/required";
import { searchHits, searchIndex } from "@/lib/stone/search";
import { emptyBlock, seed } from "@/lib/stone/seed";
import type { Block } from "@/lib/stone/types";

const scope = { views: new Set(["inventory"]), parties: new Set<string>() };

describe("alias names", () => {
  it("keeps each name once and never the actual name", () => {
    expect(cleanAliases([" Kishangarh  White ", "kishangarh white", "", "CARRARA WHITE", "Super White"], "Carrara White")).toEqual(["Kishangarh White", "Super White"]);
    expect(cleanAliases([" "], "X")).toBeUndefined();
  });
  it("a lot goes by its own names and its block's, and search finds both by any of them", () => {
    const db = seed();
    const lot = db.lots.find((l) => l.blockId)!;
    const block = db.blocks.find((b) => b.id === lot.blockId)!;
    block.aliases = ["Zebra Queen"];
    lot.aliases = ["Moon River"];
    expect(lotAliases(db, lot)).toEqual(["Moon River", "Zebra Queen"]);
    const idx = searchIndex(db, scope);
    const keys = (q: string) => searchHits(idx, q, 50).hits.map((h) => h.key);
    expect(keys("zebra")).toEqual(expect.arrayContaining([`b${block.id}`, `l${lot.id}`]));
    expect(keys("moon river")).toEqual([`l${lot.id}`]);
    expect(knownAliases(db, block.variety.toUpperCase())).toEqual(expect.arrayContaining(["Zebra Queen", "Moon River"]));
  });
});

describe("block sizes", () => {
  it("accepts any size and weight", () => {
    const b: Block = { ...emptyBlock(), no: "B-1", variety: "X", source: "own_mine", mine: "M", date: "2026-12-15", l: 900, w: 500, h: 400, tonnes: 500, rate: 1, status: "at_mine" };
    expect(blockProblems(b, { costs: true })).toEqual([]);
  });
});
