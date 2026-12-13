// Party ledgers: what customers owe and what we owe suppliers.
import { describe, expect, it } from "vitest";
import { seed } from "@/lib/stone/seed";
import { ledgers, owed, saleOpen } from "@/lib/stone/ledger";
import { saleTotals } from "@/lib/stone/calc";

const db = seed();

describe("ledgers on the sample company", () => {
  for (const kind of ["customer", "supplier", "vendor", "transporter"] as const) {
    it(`${kind}: balance is billed − paid, and the lines add up`, () => {
      for (const l of ledgers(db, kind)) {
        expect(Math.round(l.balance)).toBe(Math.round(l.billed - l.paid));
        expect(Math.round(l.entries.reduce((a, e) => a + e.bill, 0))).toBe(Math.round(l.billed));
        expect(Math.round(l.entries.reduce((a, e) => a + e.paid, 0))).toBe(Math.round(l.paid));
        expect(l.overdue).toBeGreaterThanOrEqual(0);
        expect(l.overdue).toBeLessThanOrEqual(Math.max(0, l.balance) + 1);
      }
    });
  }
  it("money to collect is the sum of positive customer balances", () => {
    const o = owed(db, "customer");
    const want = o.ledgers.reduce((a, l) => a + Math.max(0, l.balance), 0);
    expect(o.due).toBeCloseTo(want < 1 ? 0 : want, 2);
  });
  it("an invoice is never more unpaid than its own total", () => {
    const open = saleOpen(db);
    for (const s of db.sales) {
      const p = db.parties.find((x) => x.id === s.customerId);
      const total = saleTotals(s, db.settings.state, p?.state ?? db.settings.state).total;
      const left = open.get(s.id) ?? 0;
      expect(left).toBeGreaterThanOrEqual(-1);
      expect(left).toBeLessThanOrEqual(Math.round(total) + 1);
    }
  });
});
