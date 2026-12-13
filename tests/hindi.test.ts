// Hindi: whole texts and patterns translate; names, codes and ordinary sentences caught by a short pattern do not.
import { describe, expect, it } from "vitest";
import { hi, loadDict } from "@/lib/i18n/hindi";
import HI from "@/lib/i18n/hi.json";

loadDict(HI as Parameters<typeof loadDict>[0]);

describe("Hindi", () => {
  it("translates whole texts and keeps the spaces around them", () => {
    expect(hi("Save")).toBe("सेव करें");
    expect(hi("  Dashboard ")).toBe("  डैशबोर्ड ");
  });
  it("fills patterns with the numbers and names in them", () => {
    expect(hi("3 blocks")).toBe("3 ब्लॉक");
    expect(hi("1 block")).toBe("1 ब्लॉक");
    expect(hi("Block MW-228")).toBe("ब्लॉक MW-228");
  });
  it("leaves names, codes and numbers alone", () => {
    expect(hi("Rathi Stone Cutters")).toBeNull();
    expect(hi("SSG/26-27/0216")).toBeNull();
    expect(hi("₹13.43 L")).toBeNull();
  });
  it("does not let a short pattern swallow a sentence", () => {
    const out = hi("Block cutter operator · Unit");
    expect(out === null || !/ब्लॉक cutter/.test(out)).toBe(true);
    expect(hi("116 t · 5,344 sq ft slabs in 3 lots")).toBe("116 टन · 3 लॉट में 5,344 स्क्वेयर फीट स्लैब");
  });
  it("every pattern keeps the numbered holes of its English", () => {
    for (const [en, h] of Object.entries(HI.patterns as Record<string, string>)) {
      const holes = new Set(en.match(/\{\d+\}/g) ?? []);
      for (const x of h.match(/\{\d+\}/g) ?? []) expect(holes.has(x)).toBe(true);
    }
  });
});
