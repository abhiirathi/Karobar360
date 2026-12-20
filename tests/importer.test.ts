// Import from Excel on Blocks and Slabs: the template, a filled file, and rows filled on the screen.
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildTemplate, placePaste, planImport, planRows, stockSheet, type StockKind } from "@/lib/stone/importer";
import { blockProblems } from "@/lib/stone/required";
import { seed } from "@/lib/stone/seed";

const row = (kind: StockKind, v: Record<string, string>, costs = true) => stockSheet(kind, costs).cols.map((c) => v[c.key] ?? "");
const B = { no: "kt-1", variety: "Katni Beige", l: "200", w: "150", h: "100" };

describe("import blocks and slabs", () => {
  it("adds blocks: size in any unit, weight from the size, factory into Masters", () => {
    const db = seed();
    const p = planRows([row("blocks", { ...B, factory: "New Stone Factory", godown: "Main yard" }), [], row("blocks", { no: "KT-2", variety: "Katni Beige", l: "100", w: "60", h: "40", unit: "inch", tonnes: "11.2" })], db, "blocks");
    expect(p.issues).toEqual([]);
    expect(p.sheets).toEqual([{ name: "Blocks", added: 2, updated: 0, skipped: 0 }]);
    p.apply(db, "f3");
    const [a, b] = ["KT-1", "KT-2"].map((n) => db.blocks.find((x) => x.no === n)!);
    const f = db.parties.find((x) => x.kind === "factory" && x.company === "New Stone Factory")!;
    expect(a).toMatchObject({ firmId: "f3", status: "godown", godown: "Main yard", tonnes: 0, billedTonnes: 8.1, direct: true, factory: "New Stone Factory", factoryId: f.id });
    expect(b).toMatchObject({ l: 254, w: 152.4, h: 101.6, tonnes: 11.2 });
    expect(blockProblems(a, { costs: true })).toEqual([]);
  });
  it("updates a block with the same number instead of adding it again", () => {
    const db = seed(), n = db.blocks.length;
    planRows([row("blocks", B)], db, "blocks").apply(db, "f3");
    const p = planRows([row("blocks", { ...B, no: "KT-1", grade: "B" })], db, "blocks");
    expect(p.sheets[0]).toMatchObject({ added: 0, updated: 1 });
    p.apply(db, "f3");
    expect(db.blocks.length).toBe(n + 1);
    expect(db.blocks.find((b) => b.no === "KT-1")!.grade).toBe("B");
  });
  it("never puts a cut or sold block back in stock", () => {
    const db = seed();
    const cut = db.blocks.find((b) => db.lots.some((l) => l.blockId === b.id))!, was = { status: cut.status, l: cut.l };
    const p = planRows([row("blocks", { ...B, no: cut.no, status: "In godown" })], db, "blocks");
    expect(p.issues[0].text).toMatch(/already cut, sold/);
    p.apply(db);
    expect(db.blocks.find((b) => b.id === cut.id)).toMatchObject(was);
  });
  it("says which rows cannot be read", () => {
    const p = planRows([row("blocks", { no: "Q-1" }), row("blocks", { no: "Q-2", variety: "X" }), row("blocks", { ...B, l: "abc", tonnes: "5" })], seed(), "blocks");
    expect(p.issues.map((x) => [x.row, x.text])).toEqual([[1, "Missing Quality; row skipped"], [3, 'Length: "abc" is not a number'], [2, "Enter length, width and height, or the weight; row skipped"]]);
    expect(p.total).toBe(1);
  });
  it("adds slab lots with a record per slab; the total is exact", () => {
    const db = seed();
    const p = planRows([row("slabs", { lotNo: "Z-1", variety: "Katni Beige", pieces: "7", sqft: "200", listRate: "90" }), row("slabs", { lotNo: "Z-2", variety: "Katni Beige", pieces: "10", l: "9", w: "5", unit: "feet" })], db, "slabs");
    expect(p.issues).toEqual([]);
    p.apply(db, "f3");
    const [a, b] = ["Z-1", "Z-2"].map((n) => db.lots.find((x) => x.lotNo === n)!);
    expect(a).toMatchObject({ pieces: 7, sqft: 200, available: 200, firmId: "f3", site: "depot" });
    expect(a.slabs!.length).toBe(7);
    expect(b.slabs![0]).toMatchObject({ l: 274.32, w: 152.4 });
    expect(b.sqft).toBeCloseTo(450, 0);
  });
  it("uploading a lot again after a sale does not bring sold slabs back", () => {
    const db = seed();
    const lot = db.lots.find((l) => db.sales.some((s) => s.lines.some((x) => x.lotId === l.id)))!, was = lot.available;
    planRows([row("slabs", { lotNo: lot.lotNo, variety: lot.variety, pieces: "99", sqft: "9999", listRate: "123" })], db, "slabs").apply(db);
    expect(db.lots.find((l) => l.id === lot.id)).toMatchObject({ available: was, listRate: 123 });
  });
  it("hides costs, and adds nothing to Masters, for people without those rights", () => {
    const db = seed(), n = db.parties.length;
    expect(stockSheet("blocks", false).cols.map((c) => c.key)).not.toContain("rate");
    expect(stockSheet("slabs", false).cols.map((c) => c.key)).not.toContain("cost");
    const p = planRows([row("blocks", { ...B, factory: "Unknown Works" }, false)], db, "blocks", { costs: false, masters: false });
    expect(p.issues[0].text).toMatch(/Unknown Works: not in Masters/);
    p.apply(db, "f3");
    expect(db.parties.length).toBe(n);
  });
  it("pastes by position, or by heading when the headings are copied too", () => {
    const def = stockSheet("blocks");
    expect(placePaste(def, "A-1\tKatni\r\nA-2\tKota\r\n", 3, 0)).toEqual([[3, 0, "A-1"], [3, 1, "Katni"], [4, 0, "A-2"], [4, 1, "Kota"]]);
    const at = (k: string) => def.cols.findIndex((c) => c.key === k);
    expect(placePaste(def, "Quality *\tBlock no\tOther\nKatni\tA-1\tzz", 0, 5)).toEqual([[0, at("variety"), "Katni"], [0, at("no"), "A-1"]]);
  });
  it("reads its own template back, and older ones with sizes in cm", async () => {
    for (const kind of ["blocks", "slabs"] as const) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await (await buildTemplate("Test", kind)).arrayBuffer());
      const ws = wb.worksheets[1];
      expect((await planImport(new File([await wb.xlsx.writeBuffer()], "t.xlsx"), seed(), kind)).total).toBe(0);
      ws.getRow(3).values = row(kind, kind === "blocks" ? B : { lotNo: "Z-9", variety: "Katni", sqft: "100" });
      const p = await planImport(new File([await wb.xlsx.writeBuffer()], "t.xlsx"), seed(), kind);
      expect([p.total, p.issues]).toEqual([1, []]);
    }
    // Saved by a program that writes the links to its notes another way: the cells are still read.
    const { unzipSync, zipSync, strFromU8, strToU8 } = await import("fflate");
    const z = unzipSync(new Uint8Array(await (await buildTemplate("Test", "slabs")).arrayBuffer()));
    const rel = Object.keys(z).find((k) => /worksheets\/_rels\/sheet2/.test(k))!;
    z[rel] = strToU8(strFromU8(z[rel]).replace(/Target="\.\.\//g, 'Target="/xl/'));
    expect((await planImport(new File([zipSync(z) as BlobPart], "t.xlsx"), seed(), "slabs")).issues[0].text).toMatch(/No rows found/);
    const old = new ExcelJS.Workbook(), ws = old.addWorksheet("Blocks");
    ws.addRow(["Block no *", "Variety *", "Length cm", "Width cm", "Height cm"]); ws.addRow([]); ws.addRow(["O-1", "Kota", 200, 150, 100]);
    const db = seed();
    (await planImport(new File([await old.xlsx.writeBuffer()], "o.xlsx"), db)).apply(db);
    expect(db.blocks.find((b) => b.no === "O-1")).toMatchObject({ variety: "Kota", l: 200, w: 150, h: 100 });
  });
});
