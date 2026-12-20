// Factory names on blocks, and the Excel / PDF tables of blocks, slabs and sales invoices.
import { describe, expect, it } from "vitest";
import { blocksAt, factoryInUse, factoryKey, factoryName, factoryStock, linkBlocks, placeAt, unlisted } from "@/lib/stone/factories";
import { blankDirectBlock, makeDirectBlock } from "@/lib/stone/directblock";
import { saleTotals } from "@/lib/stone/calc";
import { transfer } from "@/lib/stone/firms";
import { inStock } from "@/lib/stone/godowns";
import { heldFor } from "@/lib/stone/reserve";
import { emptyParty, seed } from "@/lib/stone/seed";
import { tablePdf } from "@/lib/stone/sheetPdf";
import type { Sheet } from "@/lib/stone/sheetExport";
import { allSlabs } from "@/lib/stone/slabs";
import { blocksSheet, lotsSheet, saleLinesSheet, salesSheet, slabsSheet } from "@/lib/stone/stockSheets";
import type { Block, Party } from "@/lib/stone/types";
import { hasAllSegments } from "@/lib/stone/flow";
import { ledgerOf, ledgers } from "@/lib/stone/ledger";

const block = (no: string, factory?: string, p: Partial<Block> = {}): Block => ({ ...makeDirectBlock({ ...blankDirectBlock(no), variety: "Katni Beige", l: 200, w: 150, h: 100, tonnes: 8, factory }, 2.7), ...p });
const col = (s: Sheet, name: string) => s.rows.map((r) => r[s.head.indexOf(name)]);
const sum = (xs: unknown[]) => xs.reduce<number>((a, x) => a + (Number(x) || 0), 0);

describe("factory of a block", () => {
  it("is optional and saved only when typed", () => {
    expect("factory" in block("A-1")).toBe(false);
    expect("factory" in block("A-1", "  ")).toBe(false);
    expect(block("A-1", " Shree Factory ").factory).toBe("Shree Factory");
  });
  const party = (id: string, company: string): Party => ({ ...emptyParty("factory"), id, company });
  it("shows the master's name, also for blocks that carry only a name", () => {
    const db = { parties: [party("f1", "Shree Factory")], blocks: [block("A-1", "shree  factory"), { ...block("A-2"), factory: "Old name", factoryId: "f1" }, block("A-3", "Balaji"), block("A-4")] };
    expect(db.blocks.map((b) => factoryName(db, b))).toEqual(["Shree Factory", "Shree Factory", "Balaji", ""]);
    expect(db.blocks.map((b) => factoryKey(db, b))).toEqual(["f1", "f1", "balaji", ""]);
    expect(blocksAt(db, db.parties[0]).length).toBe(2);
    expect(unlisted(db)).toEqual([{ name: "Balaji", blocks: 1 }]);
    expect(factoryInUse(db, db.parties[0])).toBe(true);
  });
  it("counts only blocks still available, those without a factory last", () => {
    const rows = factoryStock({ parties: [party("f1", "Shree")] }, [block("A-1", "Balaji"), block("A-2", "Shree"), { ...block("A-3"), factoryId: "f1" }, block("A-4", "Shree", { status: "sold" }), block("A-5", "Shree", { status: "processing" }), block("A-6"), block("A-7"), block("A-8")]);
    expect(rows.map((r) => [r.name, r.blocks, r.tonnes])).toEqual([["Shree", 2, 16], ["Balaji", 1, 8], ["", 3, 24]]);
  });
  it("keeps its blocks when it is added to Masters or renamed", () => {
    const db = { parties: [party("f1", "Balaji Marble")], blocks: [block("A-1", "balaji"), block("A-2", "Other")] };
    linkBlocks(db, db.parties[0], "Balaji");
    expect(db.blocks[0]).toMatchObject({ factory: "Balaji Marble", factoryId: "f1" });
    expect(db.blocks[1].factoryId).toBeUndefined();
    db.parties[0].company = "Balaji Stones";
    expect(factoryName(db, db.blocks[0])).toBe("Balaji Stones");
    expect(placeAt(db.blocks[0])).not.toHaveProperty("factoryId");
  });
  it("keeps a ledger: charges raise what we owe, payments lower it", () => {
    const db = seed();
    const p = db.parties.find((x) => x.kind === "factory")!;
    const pay = (id: string, amount: number, entry?: "opening" | "bill") => ({ id, date: "2026-12-10", partyId: p.id, dir: "out" as const, amount, mode: "bank" as const, ref: "", note: "", ...(entry ? { entry, title: "Yard rent" } : {}) });
    db.payments = [...(db.payments ?? []), pay("x1", 5000, "opening"), pay("x2", 12000, "bill"), pay("x3", 7000)];
    expect(ledgerOf(db, p, "factory")).toMatchObject({ billed: 17000, paid: 7000, balance: 10000 });
    expect(ledgers(db, "factory").map((l) => l.party.id)).toEqual([p.id]);
  });
  it("live inventory strip is only for companies with mine, unit and distribution", () => {
    const db = seed();
    expect(hasAllSegments(db)).toBe(true);
    for (const kind of ["mine", "processing", "distribution"]) {
      const s = { ...db.settings, firms: db.settings.firms!.filter((f) => f.kind !== kind) };
      expect(hasAllSegments({ ...db, settings: s })).toBe(false);
    }
  });
  it("is dropped when the block moves to another firm", () => {
    const db = seed();
    const b = db.blocks.find((x) => x.status === "at_mine" && x.source === "own_mine")!;
    b.factory = "Shree";
    expect(transfer(b, db.settings, { date: "2026-12-20", to: "f2", doc: "DC/1", value: 0, note: "", vehicleNo: "", freight: 0 } as Parameters<typeof transfer>[2])).toBe(true);
    expect("factory" in b).toBe(false);
  });
});

describe("export tables", () => {
  const db = seed();
  it("every row has a cell for every heading", () => {
    const info = { state: () => db.settings.state, open: () => 0 };
    for (const s of [blocksSheet(db, db.blocks, true), lotsSheet(db, db.lots, true), slabsSheet(db, allSlabs(db), heldFor(db)), salesSheet(db, db.sales, info), saleLinesSheet(db, db.sales)]) {
      expect(s.rows.length).toBeGreaterThan(0);
      for (const r of s.rows) expect(r.length).toBe(s.head.length);
      for (const i of [...(s.money ?? []), ...(s.dates ?? []), ...(s.total ?? []), ...(s.pdf ?? [])]) expect(s.head[i]).toBeTruthy();
    }
  });
  it("keeps costs out for someone who may not see them", () => {
    expect(blocksSheet(db, db.blocks, false).head.join()).not.toMatch(/Cost/);
    expect(lotsSheet(db, db.lots, false).head.join()).not.toMatch(/[Cc]ost/);
    expect(blocksSheet(db, db.blocks, true).head).toContain("Cost ₹");
  });
  it("invoice rows add up to the invoice, and carry no cash part", () => {
    const sales = structuredClone(db.sales);
    sales[0].lines[0].actualRate = sales[0].lines[0].rate + 100;
    const s = salesSheet(db, sales, { state: () => db.settings.state, open: (x) => (x.paid ? 0 : 1000) });
    sales.forEach((x, i) => {
      const at = (n: string) => Number(s.rows[i][s.head.indexOf(n)] ?? 0);
      const t = saleTotals(x, db.settings.state, db.parties.find((p) => p.id === x.customerId)?.state ?? db.settings.state);
      expect(at("Total ₹")).toBe(Math.round(t.total));
      expect(at("Taxable ₹") + at("CGST ₹") + at("SGST ₹") + at("IGST ₹") + at("Round off ₹")).toBeCloseTo(at("Total ₹"), 1);
    });
    expect(sum(col(saleLinesSheet(db, sales), "Amount ₹"))).toBeCloseTo(sum(col(s, "Taxable ₹")), 0);
  });
  it("writes a PDF with every row, over as many pages as needed", async () => {
    const stock = db.blocks.filter(inStock);
    const many = Array.from({ length: 70 }, (_, i) => ({ ...stock[i % stock.length], no: `T-${i}` }));
    const doc = await tablePdf(blocksSheet(db, many, true), { company: "Test Marbles", title: "Blocks" });
    expect(doc.getNumberOfPages()).toBe(3);
    const raw = doc.output();
    expect(raw).toContain("(T-0)");
    expect(raw).toContain("(T-69)");
    expect(raw).toContain("(Total)");
  });
});
