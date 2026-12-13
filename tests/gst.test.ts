// GST on invoices and the e-invoice file: tax split, totals and rounding.
import { describe, expect, it } from "vitest";
import { saleTaxable, saleTotals, lineValue } from "@/lib/stone/calc";
import { eInvoice } from "@/lib/stone/gst";
import { seed } from "@/lib/stone/seed";
import type { Sale } from "@/lib/stone/types";

const sale = (o: Partial<Sale>): Sale => ({ lines: [], freight: 0, gstRate: 18, ...o }) as Sale;

describe("invoice totals", () => {
  it("line value is sq ft × rate, or tonnes × rate when sold by weight", () => {
    expect(lineValue({ sqft: 100, rate: 55, tonnes: undefined })).toBe(5500);
    expect(lineValue({ sqft: 100, rate: 6000, tonnes: 2.5 })).toBe(15000);
  });
  it("taxable includes freight", () => {
    expect(saleTaxable(sale({ lines: [{ sqft: 100, rate: 50 }] as Sale["lines"], freight: 2000 }))).toBe(7000);
  });
  it("same state: CGST + SGST, half each", () => {
    const t = saleTotals(sale({ lines: [{ sqft: 1000, rate: 100 }] as Sale["lines"] }), "08", "08");
    expect(t).toMatchObject({ taxable: 100000, tax: 18000, cgst: 9000, sgst: 9000, igst: 0, total: 118000, inter: false });
  });
  it("other state: IGST only", () => {
    const t = saleTotals(sale({ lines: [{ sqft: 1000, rate: 100 }] as Sale["lines"] }), "08", "07");
    expect(t).toMatchObject({ cgst: 0, sgst: 0, igst: 18000, total: 118000, inter: true });
  });
  it("zero-rated export carries no tax", () => {
    const t = saleTotals(sale({ lines: [{ sqft: 1000, rate: 100 }] as Sale["lines"], gstRate: 0 }), "08", "96");
    expect(t.tax).toBe(0);
    expect(t.total).toBe(100000);
  });
});

describe("e-invoice file for every sample invoice", () => {
  const db = seed();
  for (const s of db.sales) {
    it(`${s.invoiceNo} adds up`, () => {
      const e = eInvoice(db, s);
      const items = e.ItemList;
      const sum = (k: keyof (typeof items)[number]) => items.reduce((a, x) => a + Number(x[k]), 0);
      // Taxable value of the lines matches the invoice (freight is a line when charged).
      expect(Math.abs(sum("AssAmt") - e.ValDtls.AssVal)).toBeLessThanOrEqual(0.05 * items.length + 0.01);
      // Tax: either IGST or CGST+SGST, never both.
      expect(e.ValDtls.IgstVal > 0 && e.ValDtls.CgstVal > 0).toBe(false);
      expect(e.ValDtls.CgstVal).toBeCloseTo(e.ValDtls.SgstVal, 2);
      // Invoice total is whole rupees and the round-off is under a rupee.
      expect(Number.isInteger(e.ValDtls.TotInvVal)).toBe(true);
      expect(Math.abs(e.ValDtls.RndOffAmt)).toBeLessThan(1);
      expect(e.DocDtls.No.length).toBeLessThanOrEqual(16);
    });
  }
});
