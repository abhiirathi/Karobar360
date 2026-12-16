// Sizes typed in inches or feet are saved in cm and must come back exactly as typed.
import { describe, expect, it } from "vitest";
import { cmTo, sizeText, toCm } from "@/components/stone/ui";

describe("sizes", () => {
  it("every whole, half, quarter and eighth of an inch comes back as typed", () => {
    for (let v = 0.125; v <= 200; v += 0.125) { expect(cmTo(toCm(v, "in"), "in")).toBe(v); expect(sizeText([toCm(v, "in")], "in")).toBe(`${v} inch`); }
  });
  it("feet to two decimals come back as typed", () => {
    for (let i = 1; i <= 2000; i++) expect(cmTo(toCm(i / 100, "ft"), "ft")).toBe(i / 100);
  });
  it("shows a saved block in the unit picked", () => {
    const b = [116, 75, 50].map((x) => toCm(x, "in"));
    expect(sizeText(b, "in")).toBe("116 × 75 × 50 inch");
    expect(sizeText(b, "cm")).toBe("294.64 × 190.5 × 127 cm");
  });
});
