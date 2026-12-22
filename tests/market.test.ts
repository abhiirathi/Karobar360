import type { Block, SlabLot } from "@/lib/stone/types";
import { publicPrice } from "@/lib/market/project";
import { priceText } from "@/lib/market/calc";
import { describe, expect, it } from "vitest";
import { seed } from "@/lib/stone/seed";
import { saveReserve } from "@/lib/stone/reserve";
import { syncLot } from "@/lib/stone/slabs";
import type { StoneDB } from "@/lib/stone/types";
import { idOfPath, listingsOf, lotListing, onShow, publicPhoto, slugify, stoneHref, validSlug, yardOf } from "@/lib/market/project";
import { stoneLook, materialOf } from "@/lib/market/stones";
import { stoneNeed } from "@/lib/market/calc";

const o = { slug: "test-yard" };
const FILE = "file:0b9e4d1c-1111-4222-8333-444455556666";
const db = (): StoneDB => { const d = seed(); d.settings.market = { on: true, slug: "test-yard", rates: true }; return d; };
const pick = (d: StoneDB) => d.lots.find((l) => (l.slabs?.filter((s) => s.status === "stock").length ?? 0) > 6)!;
const shown = (d: StoneDB, id: string) => listingsOf(o, d).find((x) => x.id === id);

describe("marketplace: live stock", () => {
  it("shows what is free in the lot, and drops when slabs are sold", () => {
    const d = db(), l = pick(d), was = shown(d, l.id)!;
    expect(was.sqft).toBeCloseTo(l.available, 0);
    const three = l.slabs!.filter((s) => s.status === "stock").slice(0, 3);
    for (const s of three) s.status = "sold";
    syncLot(l);
    const now = shown(d, l.id)!;
    expect(now.slabs).toBe(was.slabs - 3);
    expect(was.sqft - now.sqft).toBeCloseTo(three.reduce((a, s) => a + s.sqft, 0), 0);
    expect(now.items.some((s) => three.some((t) => t.id === s.id))).toBe(false);
  });
  it("takes a sold-out lot and a sold block off", () => {
    const d = db(), l = pick(d), b = d.blocks.find((x) => x.status === "godown")!;
    expect(shown(d, l.id) && shown(d, b.id)).toBeTruthy();
    for (const s of l.slabs!) if (s.status === "stock") s.status = "sold";
    syncLot(l); b.status = "sold";
    expect(shown(d, l.id)).toBeUndefined();
    expect(shown(d, b.id)).toBeUndefined();
    expect(lotListing(o, d, l).sold).toBe(true);
  });
  it("counts reserved slabs as taken, without saying who has them", () => {
    const d = db(), l = pick(d), was = shown(d, l.id)!, c = d.parties.find((p) => p.kind === "customer")!;
    const ids = l.slabs!.filter((s) => was.items.find((q) => q.id === s.id)?.free).slice(0, 2).map((s) => s.id);
    saveReserve(d, l.id, { id: "r1", customerId: c.id, slabIds: ids, on: "2026-12-22", till: "2027-01-01", rate: 100 });
    const now = shown(d, l.id)!;
    expect(now.slabs).toBe(was.slabs - 2);
    expect(now.items.filter((s) => ids.includes(s.id)).every((s) => !s.free)).toBe(true);
    expect(JSON.stringify(now)).not.toContain(c.company);
  });
});

describe("marketplace: what stays private", () => {
  it("never lets costs, suppliers, customers, racks, invoices or notes out", () => {
    const d = db();
    for (const l of d.lots) { l.note = "PRIVATE-NOTE"; l.location = "SECRET-RACK"; l.cost = 987654321; l.invoiceNo = "INV-SECRET"; }
    for (const b of d.blocks) { b.notes = "PRIVATE-NOTE"; b.defects = "SECRET-DEFECT"; b.rate = 987654321; b.mine = "SECRET-MINE"; b.eRawanna = "ER-SECRET"; b.driverPhone = "9111111111"; }
    const list = listingsOf(o, d), out = JSON.stringify([list, yardOf(o, d, list)]);
    for (const x of ["PRIVATE-NOTE", "SECRET", "987654321", "9111111111", ...d.parties.filter((p) => ["customer", "supplier", "vendor", "transporter"].includes(p.kind)).map((p) => p.company).filter((c) => c.length > 4)]) expect(out.includes(x), x).toBe(false);
    const keys = new Set(list.flatMap((x) => Object.keys(x)));
    for (const k of ["cost", "supplierId", "location", "note", "notes", "buyValue", "reserves", "trail", "rateBasis", "firmId"]) expect(keys.has(k)).toBe(false);
  });
  it("keeps the price and the quantity back unless the company shows them", () => {
    const d = db(), l = pick(d);
    d.settings.market = { on: true, slug: "test-yard", qty: false };
    const x = shown(d, l.id)!;
    expect([x.rate, x.sqft, x.slabs, x.items.length]).toEqual([0, -1, -1, 0]);
  });
  it("gives out only stored files of the company and our own pictures", () => {
    expect(publicPhoto("y", FILE)).toBe(`/api/market/img/y/${FILE.slice(5)}`);
    for (const p of ["data:image/png;base64,AAAA", "https://evil.example/x.png", "file:../../etc", "/api/stone/file/1", "/demo-photos/../x"]) expect(publicPhoto("y", p)).toBe("");
  });
});

describe("marketplace: the company's choices", () => {
  it("follows the rule, and a choice on one item beats it", () => {
    expect(onShow(undefined, {})).toBe(true);
    expect(onShow("photo", {})).toBe(false);
    expect(onShow("photo", { photos: ["x"] })).toBe(true);
    expect(onShow("pick", {})).toBe(false);
    expect(onShow("pick", { market: { show: true } })).toBe(true);
    expect(onShow("all", { market: { show: false } })).toBe(false);
    expect(onShow("off", { market: { show: true } })).toBe(false);
  });
  it("makes safe page addresses and finds a listing again from its link", () => {
    expect(slugify("Vaid Stonex Pvt. Ltd.")).toBe("vaid-stonex");
    expect(slugify("R & K Marbles LLP")).toBe("r-and-k-marbles");
    expect([validSlug("vaid-stonex"), validSlug("stones"), validSlug("a"), validSlug("-x-"), validSlug("Bad Name")]).toEqual([true, false, false, false, false]);
    const x = listingsOf(o, db())[0];
    expect(idOfPath(stoneHref(x).split("/").pop()!)).toBe(x.id);
    expect(idOfPath("no-id-here")).toBe("no-id-here");
  });
  it("drops links that are not web addresses", () => {
    const d = db();
    d.settings.market = { on: true, slug: "test-yard", website: "javascript:alert(1)", map: "https://evil.example/maps", instagram: "https://instagram.com/my.stone/" };
    const y = yardOf(o, d, []);
    expect([y.website, y.map, y.instagram]).toEqual(["", "", "my.stone"]);
  });
});

describe("marketplace: sorting and sums", () => {
  it("knows stones by name", () => {
    expect(stoneLook("Black Galaxy", "granite").colour).toBe("black");
    expect(stoneLook("Udaipur Green", "marble").colour).toBe("green");
    expect(stoneLook("Makrana Albeta", "marble").colour).toBe("white");
    expect(materialOf("Kota Blue", "other")).toBe("limestone");
  });
  it("adds cutting waste and rounds slabs up", () => {
    expect(stoneNeed({ area: 100, waste: 10, slabSqft: 55 })).toEqual({ buy: 110, slabs: 2 });
    expect(stoneNeed({ area: 100, waste: 12, slabSqft: 55 })).toEqual({ buy: 112, slabs: 3 });
    expect(stoneNeed({ area: 0, waste: 10, slabSqft: 55 })).toEqual({ buy: 0, slabs: 0 });
  });
});

describe("prices on the marketplace", () => {
  const lot = { id: "p1", lotNo: "L-1", variety: "Statuario", listRate: 95, cost: 61, available: 100, sqft: 100, createdAt: "2026-12-01" } as unknown as SlabLot;
  const block = { id: "p2", no: "B-1", variety: "Statuario", costPerTonne: 4000 } as unknown as Block;
  it("are hidden until the company shows them", () => {
    expect(publicPrice({}, lot)).toBe(0);
    expect(publicPrice({ rates: true }, lot)).toBe(95);
    expect(publicPrice({ rates: true }, block)).toBe(0);
  });
  it("follow the choice on one lot or block over the page's rule", () => {
    expect(publicPrice({ rates: true }, { ...lot, market: { price: false } })).toBe(0);
    expect(publicPrice({}, { ...lot, market: { price: true, rate: 120 } })).toBe(120);
    expect(publicPrice({ blockRates: true }, { ...block, market: { rate: 9000 } })).toBe(9000);
    expect(publicPrice({ blockRates: true }, block)).toBe(0); // no price given: never a cost in its place
  });
  it("read in the unit the company chose", () => {
    expect(priceText({ kind: "slab", per: "both", each: 3100 }, 95)).toMatchObject({ main: "₹95", unit: "per sq ft", also: "About ₹3,100 a slab" });
    expect(priceText({ kind: "slab", per: "slab", each: 3100 }, 95)?.main).toBe("₹3,100");
    expect(priceText({ kind: "block", per: "block", each: 0 }, 90000)).toMatchObject({ main: "₹90,000", unit: "for the block" });
    expect(priceText({ kind: "block", per: "tonne", each: 0 }, 0)).toBeNull();
  });
});
