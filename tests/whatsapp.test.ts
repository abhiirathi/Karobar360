// WhatsApp: owner's numbers, the 8 pm summary and messages to customers.
import { describe, expect, it } from "vitest";
import { seed } from "@/lib/stone/seed";
import { INSIGHTS, buildInsights, cleanInsights, invoiceMessage, reminderMessage, renderInsights, waNumber } from "@/lib/stone/whatsapp";
import { saleTotals } from "@/lib/stone/calc";

describe("WhatsApp numbers", () => {
  it("adds India's code to a 10-digit mobile", () => {
    expect(waNumber("98290 12345")).toBe("919829012345");
    expect(waNumber("+91 98290-12345")).toBe("919829012345");
    expect(waNumber("09829012345")).toBe("919829012345");
  });
  it("keeps other countries' numbers and rejects junk", () => {
    expect(waNumber("+971 50 123 4567")).toBe("971501234567");
    expect(waNumber("12345")).toBe("");
    expect(waNumber("")).toBe("");
  });
});

describe("daily summary", () => {
  const db = seed();
  const all = INSIGHTS.map((i) => i.key);
  it("has one line per insight picked, in the menu order", () => {
    const p = buildInsights(db, ["dues", "sales"]);
    expect(p.lines.map((l) => l.key)).toEqual(["sales", "dues"]);
    expect(buildInsights(db, all).lines).toHaveLength(all.length);
  });
  it("writes Hindi when asked", () => {
    const p = buildInsights(db, all, "hi");
    expect(p.lines.every((l) => /[ऀ-ॿ]/.test(l.text))).toBe(true);
    expect(renderInsights(p)).toContain("Sankhya OS");
  });
  it("cleans what a pen drive sends", () => {
    expect(cleanInsights({ company: "X", date: "Mon", lines: [{ key: "sales", text: "a\nb" }, { key: "bad", text: "x" }] })).toEqual({ company: "X", date: "Mon", lang: "en", lines: [{ key: "sales", text: "a b" }] });
    expect(cleanInsights({ company: "X", date: "Mon", lines: [] })).toBeNull();
    expect(cleanInsights("nope")).toBeNull();
  });
});

describe("messages to customers", () => {
  const db = seed();
  it("invoice message names the invoice and its total", () => {
    const s = db.sales[0];
    const p = db.parties.find((x) => x.id === s.customerId);
    const total = Math.round(saleTotals(s, db.settings.state, p?.state ?? db.settings.state).total);
    const m = invoiceMessage(db, s, total);
    expect(m).toContain(s.invoiceNo);
    expect(m).toContain(`₹${total.toLocaleString("en-IN")}`);
  });
  it("payment reminder lists the open amount", () => {
    const p = db.parties.find((x) => x.kind === "customer")!;
    expect(reminderMessage(db, p)).toMatch(/₹[\d,]+/);
    expect(reminderMessage(db, p, "hi")).toContain("बकाया");
  });
});
