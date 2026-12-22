import { describe, expect, it } from "vitest";
import { seed } from "@/lib/stone/seed";
import { alertNumbers, leadAlert } from "@/lib/market/alert";
import { forSale, mainFirm, ownStock, pageFirm, pageSettings, setPageSettings, stockOf } from "@/lib/market/firm";
import { listingsOf, liveOf, markOf, validSlug, yardOf } from "@/lib/market/project";
import type { StockIn } from "@/lib/market/project";

const db = () => { const d = seed(); return d as StockIn & typeof d; };
describe("a page for each firm of a group", () => {
  it("opens the distribution when no firm is named, and the one named otherwise", () => {
    const d = db(), dist = d.settings.firms!.find((f) => f.kind === "distribution")!, mine = d.settings.firms!.find((f) => f.kind === "mine")!;
    expect(mainFirm(d.settings)).toBe(dist.id);
    expect(pageFirm(d.settings, mine.id)).toBe(mine.id);
    expect(pageFirm(d.settings, "gone")).toBe(dist.id);
    expect(pageFirm({ ...d.settings, firms: [] }, "x")).toBe("");
  });
  it("shows that firm's stock under its own name, and nothing of the others", () => {
    const d = db(), dist = mainFirm(d.settings), f = d.settings.firms!.find((x) => x.id === dist)!, s = stockOf(d, dist), ls = listingsOf({ slug: "p" }, s);
    expect(yardOf({ slug: "p" }, s, ls).name).toBe(f.name);
    expect(ls.length).toBeGreaterThan(0);
    expect(ls.every((x) => s.lots.some((l) => l.id === x.id) || s.blocks.some((b) => b.id === x.id))).toBe(true);
    const mine = d.settings.firms!.find((x) => x.kind === "mine")!, m = listingsOf({ slug: "m" }, stockOf(d, mine.id));
    expect(m.every((x) => x.kind === "block")).toBe(true);
    expect(m.some((x) => ls.some((y) => y.id === x.id))).toBe(false);
    expect(JSON.stringify(liveOf(ls))).not.toMatch(/cost|supplier/i);
  });
  it("keeps slabs at the unit off sale until they are sent on, unless put on show by hand", () => {
    const d = db(), dist = mainFirm(d.settings), unit = d.settings.firms!.find((x) => x.kind === "processing")!, l = structuredClone(d.lots[0]);
    Object.assign(l, { id: "u1", firmId: unit.id, site: "unit" }); d.lots.push(l);
    expect(forSale(l, d.settings)).toBe(false);
    expect(stockOf(d, unit.id).lots.some((x) => x.id === "u1")).toBe(false);
    expect(ownStock(d, unit.id).unit).toBeGreaterThan(0);
    l.market = { show: true };
    expect(stockOf(d, unit.id).lots.some((x) => x.id === "u1")).toBe(true);
    delete l.market; l.firmId = dist; l.site = "depot";
    expect(stockOf(d, dist).lots.some((x) => x.id === "u1")).toBe(true);
  });
  it("agrees with the dashboard: shown + reserved + unit + hidden is all the stock", () => {
    const d = db();
    for (const f of d.settings.firms!) { const o = ownStock(d, f.id), all = d.lots.filter((l) => l.firmId === f.id).reduce((a, l) => a + l.available, 0); expect(o.sqft).toBeCloseTo(all, 0); expect(o.shown + o.kept + o.unit + o.hidden).toBeCloseTo(o.sqft, 0); }
  });
  it("keeps each firm's page settings apart, and an older group page with the main firm", () => {
    const d = db(), dist = mainFirm(d.settings), unit = d.settings.firms!.find((x) => x.kind === "processing")!.id;
    d.settings.market = { on: true, tagline: "old" };
    expect(pageSettings(d.settings, dist).tagline).toBe("old");
    expect(pageSettings(d.settings, unit).on).toBeUndefined();
    setPageSettings(d.settings, unit, { on: true, slabs: "off" });
    expect(pageSettings(d.settings, dist).slabs).toBeUndefined();
    expect(stockOf(d, unit).settings.market?.slabs).toBe("off");
  });
  it("marks a stone when its photo or name changes, not when it sells", () => {
    const d = db(), [x] = listingsOf({ slug: "p" }, stockOf(d, mainFirm(d.settings)));
    expect(markOf({ ...x, sqft: 1, slabs: 1, rate: 9 })).toBe(markOf(x));
    expect(markOf({ ...x, photos: ["/demo-photos/new.jpg"] })).not.toBe(markOf(x));
    expect(validSlug("open")).toBe(false);
  });
});
describe("enquiry alerts", () => {
  const l = { name: "Ritu Mehta", phone: "9829011111", city: "Jaipur", role: "Architect", kind: "stone" as const, want: "visit", items: [{ id: "l1", kind: "slab" as const, name: "Statuario", code: "L-101", slabs: 3, sqft: 94.1 }], message: "Wants to visit on Tue, 5 Jan, afternoon.\nCall before" };
  it("says who, what and when in one line", () => {
    const a = leadAlert("Shyam Stone Gallery", l);
    expect(a.buyer).toBe("Ritu Mehta, Architect, Jaipur");
    expect(a.wants).toContain("wants to visit. Statuario L-101, 3 slabs, 94 sq ft. Wants to visit on Tue, 5 Jan");
    expect(leadAlert("x", l, "hi").wants).toContain("देखने आना");
  });
  it("goes to the typed numbers, else the page's own, else nowhere when off", () => {
    expect(alertNumbers({ alertTo: "98290 12345, 98280 54321, junk" })).toEqual(["919829012345", "919828054321"]);
    expect(alertNumbers({ whatsapp: "98290 12345" }, "9000000000")).toEqual(["919829012345"]);
    expect(alertNumbers({}, "9876543210")).toEqual(["919876543210"]);
    expect(alertNumbers({ alert: false, alertTo: "9829012345" })).toEqual([]);
  });
});
