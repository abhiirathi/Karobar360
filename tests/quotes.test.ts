import { describe, expect, it } from "vitest";
import { seed } from "@/lib/stone/seed";
import { today } from "@/lib/stone/calc";
import { addDays, freeSlabs } from "@/lib/stone/reserve";
import { lotSellable } from "@/lib/stone/flow";
import { inStock } from "@/lib/stone/godowns";
import { nextQuoteNo, quoteFromLead, quoteMessage, quoteMissing, quoteState, quoteTotals, saleFromQuote } from "@/lib/stone/quotes";
import type { Lead } from "@/lib/market/types";

const lead = (items: Lead["items"], p: Partial<Lead> = {}): Lead => ({ id: "L1", at: new Date().toISOString(), kind: "stone", want: "price", name: "Ritu Mehta", phone: "+91 98290 11111", email: "", city: "Jaipur", role: "Architect", message: "", items, status: "new", ...p });
const lotOf = (db: ReturnType<typeof seed>) => db.lots.find((l) => lotSellable(l, db) && freeSlabs(l).length > 3)!;

describe("quotations", () => {
  it("carries the exact slabs, sq ft and price of the enquiry, and moves no stock", () => {
    const db = seed(), lot = lotOf(db), ids = freeSlabs(lot).slice(0, 3).map((s) => s.id), was = lot.available;
    lot.market = { rate: 240 };
    const q = quoteFromLead(db, lead([{ id: lot.id, kind: "slab", name: lot.variety, code: lot.lotNo, slabIds: ids, slabs: 3 }]));
    expect(q.lines[0].slabIds).toEqual(ids);
    expect(q.lines[0].rate).toBe(240);
    expect(q.lines[0].sqft).toBeCloseTo(lot.slabs!.filter((s) => ids.includes(s.id)).reduce((a, s) => a + s.sqft, 0), 1);
    expect(q.gstRate).toBe(18);
    expect(lot.available).toBe(was);
    expect(quoteMissing(q)).toBe("");
    expect(quoteTotals(db, q).total).toBeCloseTo(q.lines[0].sqft * 240 * 1.18, 1);
    expect(quoteMessage(db, q)).toContain(q.no);
  });
  it("becomes an invoice with only what is still free", () => {
    const db = seed(), lot = lotOf(db), ids = freeSlabs(lot).slice(0, 3).map((s) => s.id);
    const q = quoteFromLead(db, lead([{ id: lot.id, kind: "slab", name: lot.variety, code: lot.lotNo, slabIds: ids }]));
    expect(saleFromQuote(db, q, "X/1").gone).toBe(0);
    lot.slabs!.find((s) => s.id === ids[0])!.status = "sold";
    const { sale, gone } = saleFromQuote(db, q, "X/1");
    expect(gone).toBe(1);
    expect(sale.lines[0].slabIds).toEqual(ids.slice(1));
    expect(sale.invoiceNo).toBe("X/1");
    lot.slabs!.forEach((s) => { s.status = "sold"; });
    expect(saleFromQuote(db, q, "X/1").sale.lines).toHaveLength(0);
  });
  it("quotes a block by the tonne with block GST, also when priced for the whole block", () => {
    const db = seed(), b = db.blocks.find((x) => inStock(x) && x.tonnes > 0)!;
    b.market = { rate: 100000, per: "block" };
    const q = quoteFromLead(db, lead([{ id: b.id, kind: "block", name: b.variety, code: b.no }]));
    expect(q.gstRate).toBe(5);
    expect(q.lines[0].sqft * q.lines[0].rate).toBeCloseTo(100000, -2);
  });
  it("covers a wanted area with whole slabs, and counts its own numbers", () => {
    const db = seed(), lot = lotOf(db), one = freeSlabs(lot)[0].sqft;
    const q = quoteFromLead(db, lead([{ id: lot.id, kind: "slab", name: lot.variety, code: lot.lotNo, sqft: one + 1 }]));
    expect(q.lines[0].slabIds).toHaveLength(2);
    db.quotes = [q];
    expect(nextQuoteNo(db)).toMatch(/\/0002$/);
    expect(nextQuoteNo(db, "2027-04-02")).toBe("QT/27-28/0001");
    db.quotes = [{ ...q, no: "SSG-Q-41" }];
    expect(nextQuoteNo(db)).toBe("SSG-Q-42");
    expect(quoteState({ ...q, status: "sent", till: addDays(today(), -1) })).toBe("expired");
    expect(quoteState({ ...q, status: "billed", till: addDays(today(), -1) })).toBe("billed");
  });
});
